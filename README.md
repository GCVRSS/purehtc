# Pure Training Club

Site público, área do aluno e painel do dono. Next.js em `apps/web`, FastAPI em `apps/api`, Postgres local. Não usa Docker.

O escopo está em [PROMPT.md](PROMPT.md). O modelo de dados e as rotas estão em [docs/MODELO-E-ROTAS.md](docs/MODELO-E-ROTAS.md). Para colocar no ar, siga [docs/PUBLICACAO.md](docs/PUBLICACAO.md).

## Começar do zero em um computador

Os passos abaixo são para Windows, no PowerShell. É preciso ter internet.

### 1. Instalar os programas

Só na primeira vez. Pule o que já estiver instalado.

```powershell
winget install --id Git.Git -e
```

```powershell
winget install --id OpenJS.NodeJS.24 -e
```

```powershell
winget install --id astral-sh.uv -e
```

```powershell
winget install --id PostgreSQL.PostgreSQL.17 -e
```

**Feche e abra o PowerShell** para ele reconhecer os programas. Depois, instale o pnpm:

```powershell
npm.cmd install -g pnpm
```

O Python não precisa ser instalado: o uv baixa a versão certa.

### 2. Baixar e preparar o projeto

```powershell
git clone https://github.com/GCVRSS/purehtc.git
```

```powershell
cd purehtc
```

```powershell
pnpm.cmd install
```

```powershell
pnpm.cmd preparar
```

O último comando cria as configurações locais, o banco e os dados de exemplo. Pode ser repetido sem perder nada.

### 3. Abrir

Para apresentar (compila antes e fica mais rápido):

```powershell
pnpm.cmd apresentar
```

Para programar (atualiza sozinho a cada mudança):

```powershell
pnpm.cmd dev
```

Abra http://localhost:3000. Para encerrar, use Ctrl+C. O banco continua ligado; para desligá-lo, `pnpm.cmd db:stop`.

### Contas de exemplo

São fictícias e só existem no banco local. No cadastro da página inicial, abaixo de **Criar conta**, e na tela **Entrar**, há botões que entram nelas sem senha. Eles somem quando `ENVIRONMENT` não é `local`. A senha de todas é `treino-local`.

| E-mail | Acesso |
|---|---|
| `dono@example.com` | Administrador |
| `coach@example.com` | Professor |
| `aluno@example.com` | Aluno com histórico, resultados e recordes |
| `aluno2@example.com` | Aluno com plano perto do vencimento |

### Se algo der errado

- **O Postgres não foi encontrado:** defina `PG_BIN` com a pasta `bin` dele, por exemplo `$env:PG_BIN = "C:\Program Files\PostgreSQL\17\bin"`, e repita o comando.
- **Porta em uso:** feche o que estiver usando a 3000 ou a 8000. O banco usa a 54329 e não mexe em outro Postgres do computador.
- **Aulas vazias porque passou tempo:** rode `pnpm.cmd preparar` de novo. Ele completa a semana atual e a próxima com alunos, chamadas e treinos fictícios, sem apagar nada.
- **Recomeçar do zero:** rode `pnpm.cmd db:stop`, apague a pasta `.local` e rode `pnpm.cmd preparar`. **Isso apaga tudo o que foi cadastrado no banco local.**
- **Mac ou Linux:** instale Node 24, pnpm, uv e PostgreSQL pelo gerenciador do sistema e use `pnpm` no lugar de `pnpm.cmd`.

Para criar um administrador de verdade:

```powershell
node scripts/api.mjs python -m app.cli create-admin
```

Em um clone usado para programar, ative a proteção contra segredos. Ela precisa do gitleaks (`winget install --id Gitleaks.Gitleaks -e`):

```powershell
git config core.hooksPath .githooks
```

## Conferir

| Comando | O que faz |
|---|---|
| `pnpm test:api` | Testes da API, no banco `pure_test` |
| `pnpm test:web` | Build e testes no navegador (precisa do Chrome) |
| `pnpm lint` | Lint do front e da API |
| `pnpm types` | Gera os tipos do front depois de mudar rotas da API |

Não rode `test:api` e `test:web` ao mesmo tempo: os dois usam o banco `pure_test`.

## Login

A própria API cuida do acesso: senhas com Argon2 e sessões no Postgres, das quais só o hash é guardado. O token fica em um cookie que o JavaScript da página não consegue ler. Não há envio de e-mail: convites e links de nova senha são criados no painel e enviados pelo dono.

## Assistente HTC

Sem chave, o assistente fica desligado, mas os atalhos e as dúvidas funcionam. Para ligar, crie uma chave gratuita em https://console.groq.com/keys, coloque em `AI_API_KEY` no arquivo `apps/api/.env` e reinicie o `pnpm dev`. Em **Data Controls**, no painel do Groq, ative o Zero Data Retention.

- Outro provedor compatível com a API da OpenAI: troque `AI_BASE_URL` e `AI_MODEL`. Se ele não aceitar `reasoning_effort`, deixe `AI_REASONING_EFFORT` vazio.
- Limites: `AI_DAILY_PER_STUDENT` (10) e `AI_DAILY_TOTAL` (90). O plano gratuito do Groq tem teto diário por organização: confira o atual em https://console.groq.com/settings/limits.
- O assistente recebe só o conteúdo publicado pelo box e a pergunta, sem dados do aluno. Perguntas com palavras de saúde têm resposta fixa e não saem da API.

## Previsão de prova

A fórmula está em `apps/api/app/race.py`. Os fatores de cansaço são suposições iniciais, a ajustar com resultados reais.

## Mídia

Vídeos e fotos em `apps/web/public/midia` são ilustrativos e têm licença livre para uso comercial. Vídeo do hero: [Mixkit](https://mixkit.co/license/#videoFree), itens 725, 733, 52088 e 52112. Fotos: [Unsplash](https://unsplash.com/license), `treno.jpg` (v1pRzleDk2M) e `parceria.jpg` (Ut5q3JN9h_M). Para usar os do box, substitua os arquivos mantendo os nomes. O logo está em texto em `apps/web/src/components/logo.tsx`.
