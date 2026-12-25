# Prompt: plataforma web da Pure Training Club

> Status: aprovado. Decisões posteriores: tudo roda localmente, sem Docker; o login é da própria API, no lugar do Supabase Auth; o front-end e o visual têm prioridade. Os itens marcados com **[CONFIRMAR]** são suposições a validar com o dono. Até lá, use o valor indicado como configuração editável, nunca fixo no código.

## 1. Objetivo

Construa um MVP funcional da plataforma da **Pure Training Club**, box de Hyrox em Araras/SP. São três áreas:

1. **Site público:** apresenta o box e leva o visitante a marcar uma aula experimental.
2. **Área do aluno:** agendar aulas, ver o treino do dia, registrar resultados e acompanhar a evolução.
3. **Painel do dono:** controlar agenda, vagas, treinos, alunos e planos sem depender de programador.

O site público deve impressionar. As áreas logadas devem ser rápidas e simples: o aluno usa no celular, muitas vezes com uma mão, dentro do box. Todo o texto da interface é em português do Brasil.

Um app React Native virá depois e usará a mesma API. Por isso, nenhuma regra de negócio pode existir só no front-end.

## 2. Dados do negócio

- **Nome:** Pure Training Club. Instagram: @purehtc
- **Endereço:** R. Jacinto Franzini, 40, Jardim Santa Cruz, Araras/SP, 13601-213
- **WhatsApp:** (19) 99397-3461 **[CONFIRMAR]** (é o telefone do Google)
- **Horários [CONFIRMAR]:** segunda a sexta, 5h às 9h e 16h às 20h; sábado, 7h às 8h30
- **Planos [CONFIRMAR]:** 1x por semana R$ 120; 2x R$ 190; 3x R$ 220
- **Modelo de treino:** o box publica um treino por dia, e todos fazem esse treino, com cargas adaptadas por categoria

## 3. Stack

| Parte | Tecnologia |
|---|---|
| Front-end | Next.js (App Router), TypeScript, Tailwind, GSAP + ScrollTrigger, Lenis |
| Back-end | Python, FastAPI, Pydantic, SQLAlchemy, Alembic |
| Banco, login e arquivos | Supabase (Postgres, Auth, Storage) |
| Testes | Pytest na API; Playwright nos fluxos principais |

Monorepo com `apps/web` e `apps/api`. Use as versões estáveis atuais e consulte a documentação oficial em vez de confiar na memória.

**Regras de arquitetura**
- O front usa o Supabase só para autenticar. Todos os dados passam pela FastAPI.
- A API valida o JWT do Supabase e busca o papel do usuário no banco. Nunca confie em um papel enviado pelo cliente.
- Ative RLS em todas as tabelas, sem políticas de acesso para as chaves públicas.
- Gere os tipos TypeScript a partir do OpenAPI da FastAPI.
- Armazene datas em UTC. Agenda, "hoje" e "semana" seguem `America/Sao_Paulo`, com a semana começando na segunda.
- Segredos ficam só em variáveis de ambiente, com um `.env.example` sem valores reais.

## 4. Papéis e acesso

O login é único e o destino depende do papel:

- **Aluno** → `/app`. Vê e altera só os próprios dados.
- **Coach** → `/admin`, limitado a treinos, agenda e presença. Não vê valores nem altera planos.
- **Admin (dono)** → `/admin` completo.

O aluno entra por **convite do dono** (link por e-mail ou copiável para o WhatsApp). O visitante também pode criar a própria conta na página inicial, que dá direito a **um** treino experimental, marcado na hora ou depois; o dono ativa o plano depois. O primeiro admin é criado por um comando de linha, documentado no README. Aluno inativo não agenda, mas mantém o histórico.

## 5. Agendamento de aulas (núcleo do produto)

### Aluno
- Vê a agenda da semana com horário, coach, vagas restantes e treino do dia.
- Agenda e cancela com um toque, com confirmação clara do resultado.
- Com a aula lotada, entra na lista de espera e vê a sua posição.
- Vê "minhas próximas aulas" e quantas aulas do plano ainda tem na semana.
- Quando não puder agendar, vê o motivo exato: aula lotada, limite do plano, plano vencido ou prazo encerrado.

### Dono
- Cria a **grade semanal recorrente**: dia, horário, duração, vagas e coach.
- Altera uma aula específica ou toda a recorrência daquela data em diante.
- Bloqueia datas (feriado, evento) e cancela aulas, informando o motivo.
- Vê a lista de inscritos e adiciona, remove ou move alunos, inclusive acima do limite, após um aviso.
- Marca presença e falta em uma tela rápida de chamada.
- Edita as regras abaixo em **Configurações**.

### Regras editáveis e valores iniciais [CONFIRMAR]

| Regra | Inicial |
|---|---|
| Vagas por aula | 12 |
| Abertura do agendamento | 7 dias antes |
| Prazo para agendar | até 30 min antes |
| Cancelamento sem perder a aula | até 2 h antes |
| Cancelamento tardio ou falta | conta no limite semanal |
| Limite semanal | conforme o plano (1, 2 ou 3) |

### Garantias obrigatórias
- Duas pessoas disputando a última vaga: só uma consegue. Resolva com transação e bloqueio no banco e **escreva um teste de concorrência**.
- Um aluno não pode ter duas reservas ativas na mesma aula.
- Quando abre uma vaga, o primeiro da lista de espera **que ainda cumpra as regras** entra automaticamente. A promoção para quando o prazo de agendamento se encerra.
- Aula cancelada pelo box devolve o crédito semanal a todos.
- Reduzir as vagas abaixo do número de inscritos não remove ninguém; apenas impede novas reservas.
- Alterar a recorrência nunca apaga reservas em silêncio: mostre quem será afetado antes de confirmar.
- Toda ação do dono sobre a reserva de um aluno fica registrada: quem, o quê e quando.

No MVP, os avisos (promoção da lista, aula cancelada) aparecem dentro da plataforma. O painel oferece um botão que abre o WhatsApp com a mensagem pronta; o envio é manual.

## 6. Área do aluno

- **Início:** próxima aula, treino de hoje e botão de agendar.
- **Treino:** aquecimento, blocos, tempo ou repetições, cargas por categoria (Open e Pro, feminino e masculino) e observações do coach.
- **Resultado:** tempo, repetições ou carga, conforme o tipo do treino, e percepção de esforço de 1 a 10.
- **Evolução:** histórico, recordes por estação e frequência.
- **Ranking do dia:** só para quem optou por participar, separado por categoria.
- **Race Predictor:** ver seção 8.
- **Nutrição:** conteúdos gerais publicados pelo box. Plano individual só como arquivo anexado por um nutricionista, com nome e CRN. O sistema e a IA nunca geram dieta individual.
- **Perfil:** dados pessoais, categoria, objetivo, plano, vencimento e privacidade.

## 7. Painel do dono

- **Visão geral:** aulas de hoje com ocupação, alunos ativos, planos que vencem em 7 dias e alunos sem presença há 7 dias ou mais.
- **Agenda:** tudo da seção 5.
- **Treinos:** editor em blocos, calendário semanal, duplicar treino ou semana, rascunho e publicação agendada. O aluno nunca vê rascunho.
- **Alunos:** convidar, buscar, filtrar, editar, ativar e inativar; ficha com plano, presença e resultados.
- **Planos:** criar e editar planos, registrar o vencimento e marcar pagamento manualmente.
- **Conteúdo:** nutrição, avisos, equipe, horários e planos exibidos no site.
- **Interessados:** pedidos de aula experimental, com status (novo, contatado, matriculado).
- **Configurações:** regras de agendamento e dados do box.

## 8. Race Predictor

Estima o tempo de prova com uma fórmula simples e explicável, sem modelo de IA:

`8 × tempo de 1 km × fator de fadiga + soma das 8 estações + transições`

- Usa os resultados mais recentes do aluno, dando preferência aos simulados. Os fatores ficam em configuração.
- Mostra uma **faixa** de tempo, não um número exato, e a estação com maior potencial de melhora.
- Se faltarem dados, não estima: lista o que o aluno ainda precisa registrar.
- Deixa claro que é uma estimativa.

**Estações, na ordem:** SkiErg 1.000 m, Sled Push 50 m, Sled Pull 50 m, Burpee Broad Jump 80 m, Remo 1.000 m, Farmers Carry 200 m, Sandbag Lunges 100 m, Wall Balls 100 repetições. Cada uma é precedida por 1 km de corrida. Confira distâncias, repetições e cargas no regulamento oficial vigente.

## 9. Assistente virtual

Um chat na área do aluno que responde sobre o treino do dia, técnica das estações, agenda, regras do box e Hyrox.

- **Provedor trocável** por variável de ambiente. Comece com um plano gratuito, conferindo antes os limites e termos atuais. Inclua um provedor falso para os testes.
- **Sem dados pessoais no prompt:** nada de nome, contato, peso, lesões ou histórico. Avise o aluno para não digitar esse tipo de informação.
- Horários, vagas e "minhas aulas" vêm **direto do banco**, por atalhos no chat, sem gastar IA.
- As respostas se baseiam no conteúdo cadastrado pelo box. Sem informação, o assistente diz que não sabe e indica o coach.
- O assistente só informa. Não agenda, não cancela e não altera dados.
- Em caso de dor, lesão, remédio ou dieta individual, orienta procurar um profissional.
- Limite por aluno (inicial: 10 perguntas por dia) e limite global. Se a cota acabar ou o provedor falhar, mostra uma mensagem clara e os atalhos continuam funcionando.
- Disponível só para maiores de 18 anos, por exigência de alguns provedores.

## 10. Site público e direção visual

**Identidade:** preto, amarelo neon próximo ao do logo e branco. Títulos em sans itálica, pesada e condensada, que converse com o logo; texto em sans neutra e legível. Números grandes de cronômetro e bandeiras de estação são os elementos gráficos da marca. O amarelo marca ação e destaque; não espalhe por tudo.

**Referência de movimento:** landonorris.com, pela qualidade da abertura, das transições e do scroll. Não copie layout, textos, código ou arquivos.

**Sequência**
1. **Abertura:** tela amarela, logo e cronômetro acelerando, que se abre para o hero. No máximo 2 s, uma vez por sessão, e nunca atrasa o conteúdo já carregado.
2. **Hero:** vídeo em tela cheia, frase curta e botão "Agendar aula experimental". No scroll, o vídeo encolhe até virar um quadro, enquanto um título gigante passa por trás.
3. **A prova:** seção fixa em que o scroll percorre as 8 corridas e 8 estações. O número da bandeira muda, o cronômetro avança e cada estação mostra o que é e o que exige.
4. **Treino de hoje:** prévia real, vinda da API.
5. **Horários, planos e equipe:** também vindos da API.
6. **Aula experimental:** formulário curto (nome, WhatsApp, horário preferido) que salva o interessado e oferece abrir o WhatsApp.
7. **Rodapé:** endereço, mapa, contato e Instagram.

**Cuidados**
- Evite cara de template: grade de cards iguais, degradês genéricos, brilho neon em tudo e textos motivacionais vazios.
- Com `prefers-reduced-motion`, remova a abertura, a seção fixa e o parallax, mantendo todo o conteúdo.
- No celular, simplifique as animações e use um vídeo mais leve, com imagem de capa.
- Nas áreas logadas, só transições curtas e funcionais. GSAP e Lenis não entram nesse pacote.
- Metas no celular para a página pública: LCP até 2,5 s, CLS até 0,1, INP até 200 ms.
- Contraste AA, foco visível e uso completo por teclado.

**Mídia:** não baixe fotos ou vídeos do Instagram. Use arquivos fornecidos pelo box, com autorização de quem aparece. Enquanto não chegarem, use material de banco com licença adequada ou espaços reservados fáceis de trocar, e liste o que falta.

**Marca Hyrox:** a marca principal é sempre a Pure. Use "Hyrox Training Club" e o logo oficial somente conforme as regras do afiliado, sem alterá-los nem criar um visual parecido.

## 11. Privacidade e segurança

- Consentimento registrado, com data e versão do texto, para termos, ranking e uso de imagem, cada um em separado.
- Colete o mínimo. Dados de saúde ficam **fora do MVP**.
- O aluno pode pedir a exportação e a exclusão dos dados; o dono atende pelo painel.
- Limite de tentativas nos convites, no formulário público e no chat.
- Arquivos privados só com links temporários.
- Teste que um aluno não acessa dados de outro e que o coach não acessa valores.

## 12. Fora do MVP

Pagamento online, app nas lojas, Strava, TotalPass, envio automático de WhatsApp, notificações push, várias unidades e geração de treino por IA. Não construa nem deixe botões sem função para esses itens.

## 13. Etapas

Trabalhe uma etapa por vez. Ao fim de cada uma, rode os testes, mostre o que funciona e **espere minha aprovação**.

1. **Base:** monorepo, banco, migrações, login, papéis, convites e dados de exemplo.
2. **Agendamento:** grade, reservas, lista de espera, regras e chamada, com as telas do aluno e do dono.
3. **Treinos e alunos:** editor, publicação, resultados, evolução, ranking, planos e visão geral.
4. **Site público:** direção visual, abertura, hero, a prova e demais seções.
5. **Assistente, nutrição e Race Predictor.**
6. **Acabamento:** instalação no celular (PWA), acessibilidade, desempenho, segurança e guia de publicação.

Antes da etapa 1, apresente o modelo de dados e a lista de rotas da API para eu aprovar. Antes da etapa 4, apresente a direção visual do hero.

## 14. Critérios de aceite

- [ ] O dono cria a grade, publica um treino e convida um aluno sem ajuda técnica.
- [ ] O aluno aceita o convite, agenda, cancela e registra um resultado pelo celular.
- [ ] Na disputa pela última vaga, só uma reserva é aceita, com teste automatizado.
- [ ] Ao abrir uma vaga, a lista de espera anda corretamente.
- [ ] Limite do plano, vencimento e prazos são aplicados pela API, não só pela tela.
- [ ] Cada papel acessa apenas o que deve, com teste automatizado.
- [ ] Sem IA disponível, o restante da plataforma funciona normalmente.
- [ ] O site público atinge as metas de desempenho e funciona com movimento reduzido.
- [ ] O README permite rodar tudo localmente do zero, com dados de exemplo.

## 15. Forma de trabalho

- Siga as regras de Git do meu `CLAUDE.md`: mudanças partem da `develop`, e `git add`, `commit` e `push` são executados por mim.
- Não crie contas, não contrate serviços e não publique nada sem minha autorização.
- Não invente depoimentos, números, nomes de coaches ou resultados. Dados de exemplo devem estar claramente identificados.
- Se uma decisão mudar o escopo, pergunte. Nos detalhes, escolha a opção mais simples e informe.
- Ao relatar, diga o que foi testado, o que falhou e o que ficou pendente.
