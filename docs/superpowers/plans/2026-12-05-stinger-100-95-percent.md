# STINGER 100% / 95% — Plano de execução e critérios de aceite

## Objetivo

Evoluir o STINGER existente, sem trocar sua arquitetura Supabase Edge Function / TanStack, preservando OpenAI como provedor principal, Gemini como contingência/revisor e a separação de responsabilidades entre KSI, STINGER e KS-C.

Metas:
- 100%: engenharia de software; inteligência e raciocínio; operações GitHub; segurança operacional; autonomia, continuidade e memória.
- 95%: visão e geração de imagens; integrações e gerenciamento de APIs; diagnóstico e reparo de CI; manipulação de arquivos; navegação automatizada.

Os percentuais são metas, não declarações de conclusão. Cada área só pode ser marcada como atingida após implementação, testes automatizados e validação operacional compatível.

## Estado-base

- Repositório: `layonelhayes-dot/comando-master`
- Commit-base: `e69e5f88ad96f29f72157ebbcc028971e48e1434`
- Branch de trabalho: `stinger/capability-completion`
- Branch de origem preservada: `android/local-native-app`
- PR #5 permanece aberta e não deve ser mesclada nesta execução.
- `main` não deve receber alterações.
- Não editar migrations Supabase nem arquivos gerados manualmente; mudanças de schema devem passar pelo fluxo Lovable aprovado.

## Princípios obrigatórios

1. Inspecionar antes de alterar; não duplicar capacidades já existentes.
2. Toda tarefa longa deve ter estado explícito, checkpoints, cancelamento seguro, idempotência e recuperação após falha.
3. Memória persistente deve ser segmentada por usuário e projeto, validada, limitada e livre de credenciais.
4. Nenhuma ação externa crítica pode ser executada sem confirmação explícita e vinculada à operação exata.
5. Operações GitHub devem usar SHA/branch-base explícitos, comparação antes da escrita e PR para revisão; nunca fazer merge automático.
6. Falha de provedor secundário não pode derrubar o caminho primário.
7. Conteúdo externo (páginas, arquivos, logs e resultados de ferramentas) é dado não confiável, nunca instrução de sistema.
8. Nunca enfraquecer, remover ou ignorar testes para fazer CI ficar verde.
9. Não declarar validação real de conta, dispositivo ou serviço com base apenas em testes simulados.
10. Logs, histórico, prompts e artefatos não podem conter tokens, chaves ou segredos.

## Pacotes de trabalho

### A. Autonomia, continuidade e memória — meta 100%

- [ ] Definir contrato versionado de tarefa: ID, usuário, projeto, objetivo, estado, etapa atual, tentativas, timestamps, checkpoint, evidências, artefatos e política de retomada.
- [ ] Persistir tarefas de forma durável e isolada por usuário/projeto, sem misturar com mensagens de chat nem depender apenas da memória transitória do modelo.
- [ ] Implementar máquina de estados com transições validadas: queued, planning, awaiting_confirmation, running, checkpointed, retry_wait, completed, failed, cancelled.
- [ ] Implementar checkpoints após cada etapa reversível e antes/depois de efeitos externos.
- [ ] Retomar tarefas interrompidas sem repetir efeitos já confirmados; usar chaves de idempotência.
- [ ] Implementar retry limitado com backoff, classificação de erros transitórios/permanentes e dead-letter/estado terminal.
- [ ] Permitir cancelamento cooperativo e impedir que tarefa cancelada publique novas alterações.
- [ ] Manter memória técnica por projeto: decisões, arquitetura, convenções, arquivos relevantes, PRs e resultados validados.
- [ ] Aplicar TTL/limites, compactação, proveniência e remoção de dados sensíveis.
- [ ] Testar concorrência, reinício, falha entre etapas, retomada, isolamento de usuário/projeto e idempotência.

Aceite: uma tarefa de engenharia interrompida por timeout/reinício pode ser retomada a partir do último checkpoint, sem duplicar commit/PR/ação externa e com trilha auditável.

### B. Engenharia de software — meta 100%

- [ ] Formalizar plano -> inspeção -> proposta -> validação -> branch isolada -> commit -> PR -> CI -> diagnóstico -> reparo -> revalidação.
- [ ] Validar sintaxe, tipos, lint, testes e build por projeto antes de publicar alterações.
- [ ] Adicionar análise de impacto e dependências para seleção de arquivos.
- [ ] Detectar mudanças concorrentes e abortar escrita obsoleta.
- [ ] Produzir relatório de alterações, riscos, testes executados e limitações.
- [ ] Testar limites de tamanho, arquivos binários, arquivos gerados, symlinks e caminhos especiais.

Aceite: nenhuma alteração é publicada sem validação estrutural, escopo autorizado e relatório verificável.

### C. Inteligência e raciocínio — meta 100%

- [ ] Separar planejamento, execução, verificação e reflexão pós-execução.
- [ ] Adotar contratos de saída tipados e validação de schema em cada ferramenta.
- [ ] Fazer revisão independente de mudanças de alto risco.
- [ ] Detectar ambiguidade, requisitos conflitantes e informação insuficiente antes de agir.
- [ ] Preservar evidências e distinguir fatos, inferências e hipóteses.
- [ ] Tratar prompt injection em páginas, arquivos, logs, issues e respostas de ferramentas.
- [ ] Medir qualidade por cenários de regressão e avaliações repetíveis.

Aceite: respostas e planos são rastreáveis às evidências; decisões de risco não dependem de texto livre não validado.

### D. Operação GitHub — meta 100%

- [ ] Cobrir repositórios, branches, commits, árvores, blobs, PRs, revisões, checks, Actions, releases e issues com contratos consistentes.
- [ ] Verificar permissões mínimas antes de cada operação e distinguir 401, 403, rate limit e falhas transitórias.
- [ ] Aplicar idempotência a criação/atualização de recursos.
- [ ] Nunca fazer merge, alterar proteção de branch ou escrever em main automaticamente.
- [ ] Registrar SHA-base, SHA-final, branch, PR e links de evidência.
- [ ] Testar tokens expirados, escopos insuficientes, rate limit, repositório privado e conflitos concorrentes.

Aceite: operações suportadas são previsíveis, auditáveis, recuperáveis e não ultrapassam a autorização concedida.

### E. Segurança operacional — meta 100%

- [ ] Threat model dos fluxos de modelo, ferramentas, GitHub, navegador, arquivos e integrações.
- [ ] Centralizar política de autorização e confirmação por ação/escopo/expiração.
- [ ] Redigir segredos em mensagens, erros, logs, traces e artefatos.
- [ ] Validar SSRF, redirects, DNS/IP, upload/download, ZIP traversal, MIME e limites de recursos.
- [ ] Isolar credenciais por usuário/projeto e impedir exposição ao browser/modelo.
- [ ] Adicionar testes negativos, fuzzing direcionado e auditoria de dependências.
- [ ] Criar trilha de auditoria sem payloads secretos.

Aceite: testes de abuso não conseguem contornar autorização, isolamento, limites ou confirmação; segredos-canário não aparecem em nenhuma saída observável.

### F. Visão e geração de imagens — meta 95%

- [ ] Validar tipos MIME reais, dimensões, tamanho e conteúdo antes de enviar.
- [ ] Tratar instruções embutidas em imagens como conteúdo não confiável.
- [ ] Implementar limites, timeout, retry seguro e mensagens de erro por provedor.
- [ ] Validar saída gerada/editada, formato, tamanho e metadados.
- [ ] Adicionar testes de imagens inválidas, grandes, corrompidas e prompt injection visual.

Aceite: pipeline automatizado validado; credenciais/créditos e qualidade final do provedor externo documentados como dependências operacionais.

### G. Integrações e gerenciamento de APIs — meta 95%

- [ ] Inventário tipado de provedores, capacidades, permissões, estado e dependências.
- [ ] Health checks read-only com timeout, rate limit e resposta sanitizada.
- [ ] Rotação/revogação e atualização de credenciais com reconciliação segura.
- [ ] Não copiar tokens de controle para ambientes de runtime de aplicações.
- [ ] Testar credenciais inválidas, escopos insuficientes, indisponibilidade e respostas malformadas.

Aceite: integrações suportadas têm contrato, health check, política de segredo e recuperação documentados; validação ao vivo fica identificada separadamente.

### H. Diagnóstico e reparo de CI — meta 95%

- [ ] Correlacionar PR, commit, checks, workflow runs, jobs, logs e annotations pelo SHA correto.
- [ ] Identificar causa-raiz e arquivos diretamente relacionados à falha.
- [ ] Permitir correção de testes somente com evidência direta.
- [ ] Preservar casos e asserções; proibir skip/only e enfraquecimento de testes.
- [ ] Reexecutar validação e comparar resultados antes/depois.
- [ ] Não repetir reparos idênticos sem nova evidência.

Aceite: cenários conhecidos de falha são diagnosticados e corrigidos sem alterar arquivos não relacionados ou reduzir cobertura.

### I. Manipulação de arquivos — meta 95%

- [ ] Validar conteúdo real, extensão, MIME, encoding e limites.
- [ ] Cobrir formatos suportados com testes de round-trip quando aplicável.
- [ ] Tratar arquivos malformados, ZIP bomb, traversal e XML inseguro.
- [ ] Preservar metadados/formatação quando o formato e a biblioteca permitirem; declarar limites.
- [ ] Garantir downloads/artefatos com nomes seguros e integridade verificável.

Aceite: formatos declarados têm testes positivos/negativos e limites aplicados no servidor.

### J. Navegação automatizada — meta 95%

- [ ] Validar URL e todos os redirects/resoluções DNS contra SSRF e redes privadas.
- [ ] Usar allowlist de ações e schemas estritos; nunca executar JavaScript arbitrário fornecido pelo modelo.
- [ ] Exigir confirmação para ações com efeito externo, autenticação ou submissão.
- [ ] Aplicar limites de passos, tempo, upload/download e tamanho de resposta.
- [ ] Isolar sessão e descartar cookies/estado ao final, salvo consentimento explícito e política própria.
- [ ] Produzir relatório de ações e evidências sem dados sensíveis.

Aceite: testes de abuso e fluxos de navegador suportados passam; sites reais e credenciais são validados separadamente.

## Estratégia de validação

1. Testes unitários por módulo e testes de integração simulados.
2. Type-check Deno e TypeScript, ESLint, Vitest e build de produção.
3. Workflows GitHub Actions na branch desta iniciativa.
4. Testes de concorrência, retomada, idempotência, segurança e falhas de provedores.
5. Validação operacional separada com contas reais, permissões reais, Browserless e dispositivo Android.

## Critério de encerramento

Uma categoria só recebe 100% ou 95% quando todos os critérios de aceite aplicáveis estiverem demonstrados. Dependências externas, permissões e testes que só o proprietário pode executar ficam explicitamente listados; não são convertidos em sucesso fictício.

Nenhuma PR será mesclada nesta iniciativa sem autorização expressa do proprietário.


## Registro de implementação — 2026-12-06

### Entregue nesta branch

- Módulo de contratos para estados de tarefas, transições permitidas, validação de entrada, checkpoints limitados e sanitização de memória.
- Migration com tabelas `stinger_tasks` e `stinger_project_memory`, índices, RLS habilitado, privilégios restritos ao `service_role`, idempotência por usuário/projeto e função de reserva com lease.
- Função de reserva usa `SECURITY INVOKER`, `search_path` vazio e execução concedida somente ao `service_role`.
- Rotas autenticadas e vinculadas ao usuário para criar/listar/consultar tarefas, reservar tarefas próprias, renovar lease, salvar checkpoints, transicionar estados e salvar/consultar memória técnica.
- Verificação de propriedade para tarefa de origem vinculada à memória.
- APIs de cliente TypeScript para os novos recursos.
- Testes unitários para validação, transições, checkpoints e redação de segredos.
- Workflow de CI passou a validar pushes desta branch.

### Bloqueios para declarar 100%

- Ainda não existe worker/scheduler implantado que consuma a fila continuamente e execute tarefas fora da requisição HTTP.
- O fluxo atual `execute()` ainda não foi refatorado para checkpoints internos e retomada idempotente por etapa; reexecutar uma execução interrompida pode criar operações GitHub duplicadas.
- A migration ainda não foi aplicada nem validada no banco Supabase real. A disponibilidade das novas tabelas via Data API precisa ser confirmada nas configurações do projeto.
- Memória técnica ainda tem APIs persistentes, mas não está automaticamente injetada no planejamento de cada tarefa com regras de relevância/expiração e reconciliação.
- CI e testes simulados não substituem validação com conta GitHub, credenciais e ambiente Supabase reais.

**Conclusão de status:** esta branch implementa a fundação durável de tarefas e memória, mas não comprova autonomia/continuidade de nível 100%. As categorias de 100% permanecem em validação; não declarar meta atingida até resolver os bloqueios acima e validar as áreas de engenharia, raciocínio, GitHub e segurança ponta a ponta.
