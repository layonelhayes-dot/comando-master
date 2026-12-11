# KSI — Fase 2: integração controlada

## Objetivo e limites

Integrar as fundações e os hardenings já desenvolvidos nas branches da linha KSI, preservar as capacidades existentes e formar uma linha de integração testável sem alterar `main`.

- Branch de integração: `ksi/phase2-integration-2026-12-10`.
- Base técnica: cadeia #14 → #15 → #16, iniciada no commit `4634cdffad4deec1143acba90dc95584f81e2042`.
- Nenhuma PR foi mesclada.
- Nenhuma alteração foi aplicada à branch `main`.
- Nenhum deploy ou comando de produção/Supabase foi executado.
- Nenhum adaptador de escrita real para banco de dados ou Git foi ativado.

## Integrações incorporadas

### Núcleo e governança

- Consolidação KSI/STINGER/KS-C e fundações free-first dos especialistas, herdadas da cadeia #14–#16.
- Orquestração e validação de respostas/sessões do STINGER, hardening deny-by-default e proteção do dispatcher, usando a linha #32 → #40 → #41.
- Limite de 10 MiB para payload serializável e 1.000 itens por array no dispatcher.
- Respostas inválidas não são marcadas como operações concluídas.
- Ações não classificadas como somente leitura seguem bloqueadas por padrão e exigem confirmação crítica no servidor.
- Tarefas/checkpoints têm contratos, transições e sanitização; isso não habilita worker persistente nem execução autônoma prolongada.
- Reparação de Pull Request exige confirmação explícita no cliente e continua sujeita à validação server-side.

### Especialistas e módulos

| Parte | Código incorporado | Limite operacional preservado |
|---|---|---|
| KS-BT | Planos, validação de entradas e avaliação de resultados obrigatórios (#24/#35). | Ainda não executa projetos de teste em runner isolado. |
| KS-T | Validação de evidências, pontuação e triagem explicável (#27/#37). | Não realiza pesquisa externa independente automaticamente. |
| KS-3D | Validação de malhas, limites e geração de caixa, esfera, cilindro e cone (#25/#34). | Não é pipeline completo de materiais, animação ou motor de jogo. |
| KS-S | Normalização, redaction e scanner estático local (#22/#33). | Heurísticas não substituem SAST/DAST ou pentest. |
| KS-V | Manifestos SHA-256, limites de entrada, colisões de caminho e pré-validação de restauração (#20/#31). | Não há armazenamento externo protegido nem assinatura/autenticidade de manifesto. |
| KS-I | Agregação, gargalos e distribuição de latência p50/p95 (#21/#30/#36). | Recebe eventos fornecidos; não coleta telemetria automaticamente. |
| KS-N | Validação de endpoints, permissões, respostas DNS e cadeia de redirects (#23). | Não há cliente de rede; futura conexão deve fixar IP validado no socket e revalidar redirects. |
| KS-Ts | Validação de registros, moedas, lotes, duplicidade e totais seguros (#26). | Não acessa bancos, pagamentos ou sistemas fiscais. |
| KS-DB | Validação de esquemas, SQL parametrizado e planos PostgreSQL/SQLite; hardening de entradas (#16/#38). | Driver não existe; módulo continua `development-only` e não executa SQL. |
| KS-F | Validação de repositórios, snapshots, caminhos e planos de commit; hardening (#16/#39). | Adaptador Git não existe; módulo continua `development-only` e não escreve repositórios. |

### KS-C e higiene operacional

- Validação do manifesto de aplicativo e capacidades nativas (#28).
- Testes adicionais da especificação nativa KS-C.
- Catálogo local de provedores/plugins e testes do registro de especialistas.
- Remoção do `.env` versionado; adição de `.env.example` com placeholders e regras de ignore.
- Auditoria diária que poderia gerar cobrança de IA deixou de ser agendada automaticamente; agora requer disparo manual e confirmação explícita do custo (#18).
- Chamadas automáticas de `npm audit fix` foram removidas dos workflows de validação e empacotamento. O audit continua somente leitura.

## Arquitetura documental

`docs/ARCHITECTURE.md` foi corrigido para descrever a KSI como o ecossistema completo, não como apenas um módulo. O documento descreve KSI e as 12 partes especializadas, diferencia agentes de sistemas/infraestruturas e estabelece o modelo owner-only.

As metas oficiais continuam sendo objetivos, não percentuais de progresso comprovados:
- 95%: KSI, STINGER, KS-BT, KS-T, KS-S, KS-V, KS-I e KS-N.
- 90%: KS-C, KS-3D, KS-Ts, KS-F e KS-DB.

## Reconciliação da PR #17

A PR #17 tinha alterações sobrepostas com hardenings posteriores. A linha de integração preserva os hardenings mais recentes de KS-V (#31), KS-DB (#38), KS-F (#39) e STINGER (#41), sem importar o bloco inteiro da #17.

Foram preservados elementos exclusivos e compatíveis: catálogo de plugins, testes de registro, testes de bloqueio KS-DB/KS-F, testes de especificação nativa KS-C e a chamada de reparo de PR com confirmação explícita. Os arquivos de registro/dispatcher foram consolidados manualmente para incluir as operações de KS-BT, KS-3D, KS-S, KS-I e KS-N sem remover os limites de segurança.

## Validação

No SHA validado `f9b8db32e76847e5c29cfe817b74a213b56c2555`, passaram 52 arquivos de teste e 344 testes; lint, type-check dos especialistas, testes da Edge Function, auditoria de dependências, scripts de auditoria e build web de produção. A compilação e verificação do template Android KS-C também passaram no workflow principal de validação. O build KSI Android gerou APK e AAB de debug, verificou metadados e publicou proveniência. O empacotamento multiplataforma gerou e verificou MSI Windows e archive iOS sem assinatura; ambos os artefatos e proveniências foram publicados. Security Scan passou. Um workflow standalone redundante do template Android permanece em execução; a mesma compilação já passou no workflow principal. A PR Draft #43 está aberta para revisão: https://github.com/layonelhayes-dot/comando-master/pull/43.

A presença de uma execução verde comprova apenas os comandos realizados naquele runner e SHA. Não comprova instalação física, assinatura, credenciais de produção, operação contínua ou segurança absoluta.

## Pendências técnicas que continuam bloqueadas

1. **Concluído:** gerados e versionados `package-lock.json` na raiz, `android-wrapper/package-lock.json` e `desktop-wrapper/package-lock.json` com npm 10.9.9. Os três foram validados por `npm ci --ignore-scripts`; os workflows usam `npm ci` e o `bun.lock` obsoleto foi removido.
2. Executar os testes em runners isolados para projetos externos (KS-BT) e implementar adaptador de build genérico seguro do KS-C.
3. Implementar armazenamento protegido, assinatura e recuperação real no KS-V.
4. Integrar coleta persistente de métricas no KS-I.
5. Implementar adaptador de rede do KS-N com validação DNS/socket/redirect no momento da conexão.
6. Implementar drivers e autorização server-side de uso único para KS-DB e adaptador Git isolado com aprovação vinculada ao repositório, branch, SHA e diff para KS-F. Ambos permanecem desativados.
7. Confirmar no Supabase que o único registro em `ksi_members` com `role='owner'` e `status='approved'` pertence ao UUID imutável da conta do proprietário. O runtime autoriza por UUID/role/status, não por allowlist de e-mail; o login ainda usa Supabase Auth.
8. Ampliar o ledger de aprovação de uso único para outras ações críticas (como reparo de PR, dispatch e alterações de integrações). Hoje a execução STINGER usa aprovação server-issued vinculada à solicitação; outras ações críticas ainda usam a confirmação booleana do cliente e precisam de hardening antes de automação de alto risco.
9. Validar build/instalação em hardware real e configurar certificados/assinaturas por plataforma.

## Ações reservadas ao proprietário

- Fornecer ou configurar secrets de provedores somente nos cofres apropriados.
- Confirmar permissões de GitHub App/Actions quando necessárias.
- Verificar o vínculo owner por UUID no Supabase, sem criar autorização por e-mail.
- Fornecer certificados e perfis de assinatura para Android/iOS/Windows.
- Executar testes físicos nos dispositivos e aprovar resultados.
- Revisar e aprovar qualquer PR/merge, release, deploy ou ativação de infraestrutura.

## Critério de encerramento da Fase 2

A parte autônoma da Fase 2 está concluída: linha de integração reconciliada, testes e builds aplicáveis aprovados, workflows sem correções automáticas, KS-DB/KS-F bloqueados, relatório atualizado e PR de integração Draft aberta. As validações físicas, identidade owner no Supabase, certificados, assinatura e aprovação de merge permanecem ações do proprietário; não foram simuladas nem executadas.

