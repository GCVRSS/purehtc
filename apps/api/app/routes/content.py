"""Conteúdos do box (nutrição e dúvidas) e plano alimentar anexado por nutricionista."""

import uuid
from typing import Annotated
from urllib.parse import quote

from fastapi import APIRouter, Depends, Response
from sqlalchemy import select
from sqlalchemy.orm import defer

from app.errors import AppError, not_found
from app.models import Article, ArticleKind, NutritionFile, Profile, Role
from app.schemas import (
    AdminArticleOut,
    ArticleIn,
    ArticleOut,
    NutritionFileIn,
    NutritionFileOut,
    NutritionOut,
)
from app.security import AdminUser, CurrentUser, Db, audit, require

Student = Annotated[Profile, Depends(require(Role.student))]
router = APIRouter(tags=["conteúdo"])
MAX_FILE = 5 * 1024 * 1024


def published(db: Db, kind: ArticleKind) -> list[Article]:
    return list(
        db.scalars(
            select(Article)
            .where(Article.kind == kind, Article.published)
            .order_by(Article.created_at, Article.title)
        )
    )


def _files(db: Db, student_id: uuid.UUID) -> list[NutritionFileOut]:
    rows = db.scalars(
        select(NutritionFile)
        .options(defer(NutritionFile.content))
        .where(NutritionFile.student_id == student_id)
        .order_by(NutritionFile.created_at.desc())
    )
    return [NutritionFileOut.model_validate(row) for row in rows]


# Aluno


@router.get("/me/nutrition")
def my_nutrition(student: Student, db: Db) -> NutritionOut:
    return NutritionOut(
        articles=[ArticleOut.model_validate(a) for a in published(db, ArticleKind.nutrition)],
        files=_files(db, student.id),
    )


@router.get("/me/faq")
def faq(student: Student, db: Db) -> list[ArticleOut]:
    return [ArticleOut.model_validate(a) for a in published(db, ArticleKind.faq)]


@router.get("/nutrition-files/{file_id}", response_class=Response)
def download(file_id: uuid.UUID, user: CurrentUser, db: Db) -> Response:
    """Só o próprio aluno e o dono. O professor não abre."""
    file = db.get(NutritionFile, file_id)
    if not file or (user.role != Role.admin and file.student_id != user.id):
        raise not_found("Arquivo não encontrado.")
    return Response(
        file.content,
        media_type="application/pdf",
        headers={
            "Content-Disposition": f"attachment; filename*=UTF-8''{quote(file.name)}",
            "Cache-Control": "private, no-store",
            "X-Content-Type-Options": "nosniff",
        },
    )


# Dono


@router.get("/admin/articles")
def list_articles(_: AdminUser, db: Db) -> list[AdminArticleOut]:
    rows = db.scalars(select(Article).order_by(Article.created_at, Article.title))
    return [AdminArticleOut.model_validate(a) for a in rows]


def _article(db: Db, article_id: uuid.UUID) -> Article:
    article = db.get(Article, article_id)
    if not article:
        raise not_found("Conteúdo não encontrado.")
    return article


@router.post("/admin/articles", status_code=201)
def create_article(data: ArticleIn, _: AdminUser, db: Db) -> AdminArticleOut:
    article = Article(**data.model_dump())
    db.add(article)
    db.commit()
    return AdminArticleOut.model_validate(article)


@router.put("/admin/articles/{article_id}")
def update_article(article_id: uuid.UUID, data: ArticleIn, _: AdminUser, db: Db) -> AdminArticleOut:
    article = _article(db, article_id)
    for field, value in data.model_dump().items():
        setattr(article, field, value)
    db.commit()
    return AdminArticleOut.model_validate(article)


@router.delete("/admin/articles/{article_id}", status_code=204)
def delete_article(article_id: uuid.UUID, admin: AdminUser, db: Db) -> None:
    article = _article(db, article_id)
    audit(db, admin, "delete", "article", article.id, before={"title": article.title})
    db.delete(article)
    db.commit()


@router.get("/admin/students/{student_id}/nutrition-files")
def student_files(student_id: uuid.UUID, _: AdminUser, db: Db) -> list[NutritionFileOut]:
    return _files(db, student_id)


@router.post("/admin/students/{student_id}/nutrition-files", status_code=201)
def add_file(
    student_id: uuid.UUID, data: NutritionFileIn, admin: AdminUser, db: Db
) -> list[NutritionFileOut]:
    student = db.get(Profile, student_id)
    if not student or student.role != Role.student or student.erased_at:
        raise not_found("Aluno não encontrado.")
    if len(data.content) > MAX_FILE:
        raise AppError("FILE_TOO_BIG", "O arquivo passa de 5 MB.", 413)
    if not data.content.startswith(b"%PDF-"):
        raise AppError("INVALID_FILE", "Envie um arquivo PDF.", 422)
    # O model_dump devolveria o conteúdo em base64 de novo.
    fields = data.model_dump(exclude={"content"})
    file = NutritionFile(student_id=student.id, content=data.content, **fields)
    db.add(file)
    db.flush()
    audit(db, admin, "create", "nutrition_file", file.id, after={"student_id": str(student.id)})
    db.commit()
    return _files(db, student.id)


@router.delete("/admin/nutrition-files/{file_id}", status_code=204)
def delete_file(file_id: uuid.UUID, admin: AdminUser, db: Db) -> None:
    file = db.get(NutritionFile, file_id)
    if not file:
        raise not_found("Arquivo não encontrado.")
    before = {"student_id": str(file.student_id)}
    audit(db, admin, "delete", "nutrition_file", file.id, before=before)
    db.delete(file)
    db.commit()
