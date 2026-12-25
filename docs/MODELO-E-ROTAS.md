# Modelo de dados e rotas da API

> Status: aprovado. Mudança depois da aprovação: o projeto roda sem Docker, então o login é da própria API, no lugar do Supabase Auth. O banco continua Postgres e pode ser hospedado no Supabase. Também foram adiantados o site público e os interessados (etapa 4).
>
> O número entre parênteses é a etapa em que a tabela ou rota é criada.

## 1. Tabelas

Todas têm `id` (UUID), `created_at` e `updated_at`, salvo indicação. Valores em centavos, datas e horas em UTC. Dias do calendário (`date`) seguem `America/Sao_Paulo`.

### Pessoas e acesso (1)

| Tabela | Campos principais | Observações |
|---|---|---|
| `profiles` | nome, e-mail, telefone, nascimento, papel (`student`, `coach`, `admin`), categoria, objetivo, ativo | Guarda o hash da senha (Argon2) |
| `auth_sessions` | pessoa, hash do token, validade | Desativar a pessoa encerra todas |
| `login_failures` | e-mail, quando | Bloqueia após 8 erros em 15 min |
| `invites` | tipo (`invite`, `reset`), nome, e-mail, papel, plano, validade, aceito em, revogado em, criado por | Guarda só o hash do token; uso único. Convite vale 7 dias; nova senha, 24 h |
| `consents` | pessoa, tipo (`terms`, `ranking`, `image`), versão do texto, aceito em, revogado em | Histórico; nunca é sobrescrito |
| `audit_log` | autor, ação, entidade, id, antes, depois, quando | Só recebe inserções |
| `settings` | dados do box e regras de agendamento | Uma única linha |

### Planos (1: estrutura; 3: telas e pagamentos)

| Tabela | Campos principais | Observações |
|---|---|---|
| `plans` | nome, limite semanal, preço, ativo, visível no site | Limite vazio = ilimitado |
| `memberships` | aluno, plano, início, vencimento, limite semanal, preço, pago em | Copia limite e preço: mudar o plano não altera contratos vigentes |

Um aluno não pode ter dois contratos no mesmo período (garantido no banco).

### Agendamento (2)

| Tabela | Campos principais | Observações |
|---|---|---|
| `class_templates` | dia da semana, horário, duração, vagas, coach, válido de/até | A grade recorrente |
| `class_sessions` | modelo de origem, data, início, fim, vagas, coach, status, motivo, alterada à mão | A aula real; única por modelo e data |
| `blocked_dates` | data, motivo | Feriados e eventos |
| `bookings` | aula, aluno, status, entrou na fila em, promovido em, conta no limite, cancelado por | Única por aula e aluno enquanto ativa |

As aulas são geradas algumas semanas à frente. Alterar a grade atualiza as futuras, exceto as que o dono alterou à mão.

**Status da reserva**

```
waitlisted ──> booked ──> attended
     │            ├─────> no_show          (conta no limite)
     │            ├─────> late_cancelled   (conta no limite)
     └────────────┴─────> cancelled        (não conta)
```

`cancelled` guarda a origem: aluno, dono ou aula cancelada pelo box. A contagem de falta e cancelamento tardio pode ser desligada nas regras.

### Treinos e resultados (3)

| Tabela | Campos principais | Observações |
|---|---|---|
| `workouts` | data, título, tipo de resultado (`time`, `reps`, `load`, `none`), blocos, publicar em, observações | Um por dia. Os blocos (tipo, título, descrição, minutos, cargas por categoria) ficam em JSON, porque são sempre salvos juntos. `publish_at` vazio é rascunho |
| `results` | treino, aluno, valor, esforço (1 a 10), categoria no dia, adaptado | Um por aluno e treino |
| `station_results` | aluno, estação, tempo, origem (`training`, `simulation`), data | Inclui corrida de 1 km; alimenta recordes e o Race Predictor |

### Conteúdo e relacionamento

| Tabela | Campos principais | Etapa |
|---|---|---|
| `notifications` | pessoa, tipo, texto, lida em | 2 |
| `team_members` | nome, função, foto, ordem | 4 |
| `leads` | nome, WhatsApp, horário preferido, status | 4 |
| `articles` | título, texto, tipo (`nutrition`, `faq`), publicado | As dúvidas (`faq`) alimentam o assistente |
| `nutrition_files` | aluno, PDF (até 5 MB), nutricionista, CRN | O arquivo fica no banco. Só o aluno e o dono baixam |
| `chat_usage` | aluno, dia, quantidade | Não guarda o texto das conversas |
| `data_requests` | pessoa, tipo (`export`, `delete`), status | 6 |

## 2. Como uma reserva funciona

Tudo ocorre em uma única transação:

1. Trava a aula e depois o aluno. Isso resolve a disputa pela última vaga e impede furar o limite semanal agendando duas aulas ao mesmo tempo.
2. Confere, nesta ordem: aluno ativo, aula aberta, prazo, contrato válido **na data da aula**, limite da semana **da aula** e reserva duplicada.
3. Com vaga e fila vazia, reserva. Caso contrário, responde "lotada" e o aluno decide se entra na fila.
4. Se o banco detectar um impasse entre transações, a API tenta de novo.

**Decisões sobre casos que o prompt não cobria**

- Estar na fila **não** consome o limite. Ele é conferido na promoção; quem não puder entrar é pulado e continua na fila.
- Quem for promovido **depois** do prazo de cancelamento pode sair sem perder a aula, pois não teve chance de cancelar antes.
- Aluno removido pelo dono não perde a aula.
- O dono pode ultrapassar vagas e limite semanal, mediante confirmação. Fica no histórico.
- Se todos na fila estiverem impedidos pelas regras, quem chega depois pode ocupar a vaga livre.
- Quem cancela fora do prazo e volta para a mesma aula não paga por ela duas vezes.
- Cancelar uma aula pode liberar a fila de outra em que o mesmo aluno esperava por limite.
- Inativar um aluno cancela as reservas futuras dele e faz a fila andar.

## 3. Rotas da API

Prefixo `/api/v1`. Erros seguem um formato único, com código estável (`CLASS_FULL`, `WEEKLY_LIMIT_REACHED`, `MEMBERSHIP_EXPIRED`, `BOOKING_CLOSED`) e mensagem em português.

### Públicas

| Rota | Função | Etapa |
|---|---|---|
| `GET /health` | Situação da API | 1 |
| `GET`, `POST /auth/demo` | Entrada sem senha nas contas de exemplo; só com `ENVIRONMENT=local` | 6 |
| `POST /auth/login`, `POST /auth/logout` | Entrar e sair | 1 |
| `GET /invites/{token}` | Mostra os dados do convite | 1 |
| `POST /invites/{token}/accept` | Cria o acesso e registra consentimentos | 1 |
| `GET /public/site` | Horários, planos, equipe e contato | 4 |
| `GET /public/workout-today` | Prévia do treino publicado, sem cargas nem observações | 4 |
| `GET /public/classes` | Aulas com vaga para o treino experimental | 2 |
| `POST /public/trial` | Cria a conta e agenda o treino, juntos | 2 |

### Aluno (`/me`)

| Rota | Função | Etapa |
|---|---|---|
| `GET`, `PATCH /me` | Perfil e papel | 1 |
| `PUT /me/consents/{tipo}` | Aceitar ou revogar | 1 |
| `GET /me/schedule?week=` | Agenda, vagas e se pode agendar, com o motivo | 2 |
| `GET /me/bookings` | Próximas aulas e saldo da semana | 2 |
| `POST /me/bookings` | Agendar ou entrar na fila | 2 |
| `DELETE /me/bookings/{id}` | Cancelar ou sair da fila | 2 |
| `GET /me/history` | Aulas feitas, faltas e totais | 2 |
| `GET /me/notifications`, `POST .../{id}/read` | Avisos | 2 |
| `GET /me/workouts?week=` | Treinos publicados, com o próprio resultado e o ranking de quem aceitou participar | 3 |
| `PUT`, `DELETE /me/workouts/{id}/result` | Resultado; exige aula já iniciada naquele dia | 3 |
| `GET`, `POST /me/stations` | Tempos por estação | 3 |
| `GET`, `POST /me/records`, `DELETE .../{id}` | Tempos e recordes por estação | 3 |
| `GET /me/records/prediction` | Estimativa ou dados faltantes | 5 |
| `GET /me/nutrition`, `GET /me/faq` | Conteúdos publicados e arquivos | 5 |
| `GET /nutrition-files/{id}` | Baixa o PDF; só o próprio aluno e o dono | 5 |
| `GET /me/export` | Cópia dos próprios dados | 6 |
| `GET`, `POST /me/assistant` | Situação e perguntas que restam; pergunta | 5 |
| `POST /me/data-requests` | Exportar ou excluir dados | 6 |

### Painel (`/admin`)

| Rota | Quem | Etapa |
|---|---|---|
| `GET`, `POST /admin/invites`, `POST .../{id}/revoke` | Admin | 1 |
| `GET /admin/people`, `PATCH .../{id}`, `POST .../{id}/reset-link` | Admin: ativar, desativar e nova senha | 1 |
| `GET`, `PUT /admin/settings` | Admin | 1 |
| `POST /admin/people/{id}/plan` | Admin: ativa ou renova o plano | 2 |
| `GET`, `POST`, `PATCH /admin/class-templates` | Admin | 2 |
| `POST /admin/class-templates/{id}/end` | Admin: tira o horário da grade | 2 |
| `GET`, `PUT /admin/booking-rules` | Admin: prazos, vagas e faltas | 2 |
| `POST /admin/class-templates/{id}/preview` | Admin: mostra quem será afetado | 2 |
| `GET /admin/sessions` | Admin e coach | 2 |
| `POST`, `PATCH /admin/sessions`, `POST .../{id}/cancel` | Admin | 2 |
| `GET /admin/sessions/{id}/roster` | Admin e coach: lista e fila | 2 |
| `PUT /admin/sessions/{id}/attendance` | Admin e coach: chamada | 2 |
| `POST /admin/sessions/{id}/bookings` | Admin: adicionar aluno | 2 |
| `POST /admin/bookings/{id}/move`, `DELETE /admin/bookings/{id}` | Admin | 2 |
| `GET`, `POST`, `DELETE /admin/blocked-dates` | Admin | 2 |
| `GET`, `POST`, `PUT`, `DELETE /admin/workouts` | Admin e coach | 3 |
| `POST /admin/workouts/{id}/copy`, `POST .../copy-week` | Admin e coach | 3 |
| `GET /admin/students/{id}` | Admin; professor sem contato: ficha e histórico | 2 |
| `PATCH /admin/students/{id}` | Admin | 3 |
| `GET`, `POST`, `PUT /admin/plans`, `GET /admin/people/{id}/contracts` | Admin | 3 |
| `PATCH`, `DELETE /admin/contracts/{id}` | Admin: vencimento, pagamento e desfazer renovação | 3 |
| `GET /admin/overview` | Admin | 3 |
| `/admin/leads`, `/admin/team` | Admin | 4 |
| `POST /admin/notices` | Aviso para todos os alunos ativos | 6 |
| `GET /admin/people/{id}/export`, `POST /admin/people/{id}/erase` | Cópia e exclusão dos dados de um aluno; aulas e contratos ficam sem nome | 6 |
| `/admin/articles`, `/admin/students/{id}/nutrition-files`, `/admin/nutrition-files/{id}` | Admin | 5 |
| `/admin/data-requests` | Admin | 6 |

## 4. Entrega da etapa 1

- Monorepo com `apps/web` e `apps/api` rodando localmente.
- Tabelas da etapa 1, migrações e RLS ativo, sem acesso pelas chaves públicas.
- Login único, com destino conforme o papel, e telas iniciais simples de aluno e painel.
- Convite completo: o dono cria, copia o link e a pessoa define a senha.
- Comando para criar o primeiro admin e dados de exemplo identificados como fictícios.
- Testes de permissão entre aluno, coach e admin.
