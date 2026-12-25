# Guia de publicação

Um caminho simples, sem Docker: tudo no [Render](https://render.com), com três peças na mesma região.

| Peça | Tipo no Render | Menor plano pago |
|---|---|---|
| Banco | Postgres | US$ 6/mês |
| API | Private Service | US$ 7/mês |
| Site | Web Service | US$ 7/mês |

Total de cerca de US$ 20 por mês, conforme a [página de preços](https://render.com/pricing) em 25/12/2026. Confira antes de contratar.

**O plano gratuito não serve para o box.** O banco gratuito expira em 30 dias e não tem backup, e o site gratuito dorme após 15 minutos sem visitas.

O Render não tem servidores no Brasil. Os dados dos alunos ficam fora do país, e os termos precisam dizer isso.

## Antes de publicar

- [ ] O dono confirmou grade, preços, WhatsApp, endereço e regras de agendamento.
- [ ] O dono aprovou os termos (`apps/web/src/app/termos/page.tsx`). Tire o aviso de minuta e mude `TERMS_VERSION` em `apps/api/app/routes/auth.py`.
- [ ] Logo, fotos e vídeos do box no lugar dos ilustrativos.
- [ ] Código no GitHub, testado na `develop` e levado para a `main`.

## 1. Banco

Crie um Postgres pago. Escolha a região (Virginia costuma ser a mais perto do Brasil) e use a mesma nas outras peças: a região não pode ser trocada depois.

## 2. API

Crie um **Private Service** a partir do repositório, na branch `main`. Assim ela não fica aberta na internet: só o site conversa com ela.

| Campo | Valor |
|---|---|
| Root Directory | `apps/api` |
| Build Command | `uv sync --frozen --no-dev` |
| Pre-Deploy Command | `uv run --no-dev alembic upgrade head` |
| Start Command | `uv run --no-dev uvicorn app.main:app --host 0.0.0.0 --port 8000` |

| Variável | Valor |
|---|---|
| `PYTHON_VERSION` | uma versão completa da 3.13, como `3.13.5` |
| `ENVIRONMENT` | `production` |
| `DATABASE_URL` | a *Internal Database URL* do banco |
| `WEB_URL` | `https://seu-dominio` (usado nos links de convite) |
| `AI_API_KEY` | opcional, a chave do Groq |

## 3. Site

Crie um **Web Service** do mesmo repositório, na branch `main`, sem Root Directory.

| Campo | Valor |
|---|---|
| Build Command | `npm install -g pnpm && pnpm install --frozen-lockfile && pnpm --filter web build` |
| Start Command | `pnpm --filter web exec next start --port $PORT` |

| Variável | Valor |
|---|---|
| `NODE_VERSION` | uma versão completa da 24, como `24.24.0` |
| `API_URL` | `http://ENDERECO_INTERNO_DA_API:8000/api/v1` (em Connect, Internal) |
| `SITE_URL` | `https://seu-dominio` |

`SITE_URL` entra na compilação: se mudar, publique de novo. Depois, adicione o domínio em **Custom Domains**. O HTTPS é automático, e o login só funciona com ele.

## 4. Primeiro acesso

No Shell da API, crie a conta do dono:

```bash
uv run --no-dev python -m app.cli create-admin
```

O comando também cria os dados iniciais do box e três planos. Não crie os dados de exemplo em produção: o comando `seed` se recusa a rodar lá.

Depois, no painel: confira **Ajustes**, monte a grade em **Agenda**, publique o primeiro treino e convide o professor.

## 5. Conferir no ar

- [ ] Abrir o site no celular e instalar como app.
- [ ] Criar uma conta pelo site, agendar e cancelar uma aula.
- [ ] Entrar como dono, professor e aluno.
- [ ] Baixar um plano alimentar de teste e depois apagá-lo.
- [ ] Fazer uma pergunta ao assistente, se a chave estiver ligada.

## Rotina

- **Backup:** o banco pago do Render permite voltar a qualquer momento dos últimos 3 dias. Uma vez por mês, baixe também uma cópia em **Recovery**, guarde em lugar seguro e teste a restauração em outro banco.
- **Exclusão de dados:** quem foi excluído continua nos backups até eles vencerem. Se restaurar um backup, refaça as exclusões feitas depois dele.
- **Voltar uma versão:** use **Rollback** no Render. As migrações do banco não voltam sozinhas.
- **Dependências:** rode `pnpm audit --prod` e `uvx pip-audit` uma vez por mês.

## Outros provedores

O site roda em qualquer lugar com Node 24, e a API, com Python 3.13. Se a API precisar ficar em um endereço público, tudo continua protegido por login, mas prefira a rede privada. O banco pode ser qualquer Postgres, inclusive o do Supabase: as tabelas já têm RLS ligado e sem acesso público.
