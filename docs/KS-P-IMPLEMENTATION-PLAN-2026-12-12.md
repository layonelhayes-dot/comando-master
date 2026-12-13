# KS-P — KSI Phantom: plano de implementação

**Meta oficial:** 95%  
**Branch de implementação:** `ksi/ks-p-phantom-foundation-2026-12-12`  
**Base:** `3bf3591aff956635a04f1f9a0fd9aa7897939216` (branch da PR #51; não mesclada)  
**Estado deste checkpoint:** núcleo local de governança e planejamento implementado; sem executor ofensivo/defensivo, provisionador ou persistência operacional. O catálogo marca KS-P como `core-implemented`, não como componente operacionalmente completo.

## 1. Limites arquiteturais

- KSI mantém identidade, autenticação, permissões, aprovações, persistência e auditoria central.
- STINGER permanece o único executor central. KS-P não cria shell runner, worker ou executor paralelo.
- KS-P é o domínio especializado de segurança: planeja exercícios, valida escopo, consolida resultados e recomenda ações.
- KS-S Sentinel continua responsável pelos mecanismos de segurança gerais da KSI; KS-P não o substitui.
- KS-BT valida artefatos e resultados de teste; não é tratado como sandbox executora.
- KS-T pesquisa e recomenda ferramentas; integração de tecnologia externa depende de aprovação.
- Nenhuma integração é considerada operacional apenas porque existe um contrato.

## 2. Fases de implementação

| Fase | Escopo | Dependências e gate |
|---|---|---|
| P0 — Governança | autorização, escopo exato, exclusões, expiração, trilha de aprovação, níveis de impacto | KSI permission grants e fonte autoritativa de aprovações |
| P1 — Núcleo | catálogo de capacidades, Mission Control como planejador, contratos, estado e eventos | runtime KSI e persistência |
| P2 — Cyber Range seguro | planos, provisionamento descartável, isolamento de rede, limites, expiração, limpeza | executor STINGER e provedor isolado com atestação confiável |
| P3 — Avaliação essencial | inventário, configuração, vulnerabilidades, web/API, mobile e network assessment | ferramentas aprovadas, escopo validado e evidências |
| P4 — Defesa e detecção | normalização de eventos, regras, hunting, resposta e recuperação | integração com Sentinel e adaptadores de ambiente |
| P5 — Purple Team | cenários determinísticos, telemetria esperada/observada, métricas de detecção e resposta | Cyber Range e instrumentação defensiva |
| P6 — Inteligência e investigação | procedência, confiança, grafo, timeline, forense e threat intelligence | armazenamento isolado, cadeia de custódia e fontes permitidas |
| P7 — Clientes e GRC | multi-tenant, contratos, autorizações, portal, relatórios e propostas | persistência segura e fluxo de aprovação |
| P8 — Extensões e evolução | manifesto, assinatura, permissões, sandbox, compatibilidade e rollback | KS-T, STINGER e verificação de procedência |
| P9 — Especialidades avançadas | OT/ICS, automotive, telecom, satellite, quantum, blockchain, AI, hardware | ambientes, equipamentos e especialistas específicos; não presumir disponibilidade |

## 3. Catálogo: organização sem módulos vazios

As 88 especialidades da especificação são capacidades-alvo, não 88 agentes independentes. Devem ser agrupadas por contratos e domínios. Fronteiras obrigatórias:

- Vulnerability Research descobre e reproduz falhas; Exploit Research estuda mecanismos de exploração em laboratório. Offensive executa avaliações autorizadas.
- Defense define postura e controles; Detection Engineering cria e valida detecções; Threat Hunting investiga hipóteses; Active Response aplica respostas autorizadas.
- Intelligence coleta e avalia fontes; Threat Intelligence especializa-se em ameaças; Counterintelligence protege fontes, ativos e operações da organização.
- Incident Response coordena o tratamento do incidente; Incident Command coordena papéis e decisões; Forensics preserva e analisa evidências.
- Recovery restaura ativos e serviços; Disaster Recovery trata recuperação de desastre; Backup Validation comprova recuperabilidade.
- Hardware & Firmware cobre avaliação de firmware; Hardware Security cobre propriedades e controles do dispositivo. Embedded Systems trata o software embarcado e suas interfaces.
- Mission Control planeja e acompanha; Autonomous Operations representa o ciclo de execução persistente do STINGER, não um executor paralelo do KS-P.

Especialidades avançadas permanecem planejadas até existir implementação demonstrável, dependências disponíveis e testes adequados.

## 4. Níveis de autonomia

- **N0 — Observar:** leitura e coleta dentro de permissões.
- **N1 — Analisar:** correlacionar, classificar e recomendar.
- **N2 — Preparar:** construir planos, regras e propostas sem aplicar mudanças.
- **N3 — Executar ação reversível:** somente com autorização explícita por operação, ativo, prazo e limite.
- **N4 — Alto impacto:** aprovação específica do proprietário e, quando aplicável, do responsável autorizado pelo cliente; nunca automática.

A aprovação para um exercício não se estende a outros ativos, técnicas, períodos ou ambientes.

## 5. Isolamento obrigatório do Cyber Range

Antes de qualquer exercício executável, um adaptador confiável deverá comprovar:
- egress negado por padrão;
- bloqueio de acesso a metadata e interfaces administrativas do host;
- isolamento entre laboratórios e de produção/clientes;
- limites de CPU, memória, disco, processos e tráfego;
- credenciais temporárias e revogáveis;
- expiração e limpeza verificável;
- snapshots e restauração;
- evidência assinada de configuração e estado do ambiente;
- interrupção de emergência testada.

Até essa integração, o KS-P pode validar a estrutura de uma atestação e criar planos, mas não pode liberar a execução.

## 6. Critério de conclusão

A medição deverá manter dimensões separadas:
1. cobertura das capacidades planejadas;
2. implementação funcional por requisito;
3. integração real com KSI/STINGER e adaptadores;
4. segurança e governança;
5. testes e evidências;
6. prontidão operacional.

Interface, documentação, mocks, contratos e planos não contam como execução operacional. Qualquer gate crítico ausente limita a prontidão global, mesmo que outras áreas estejam completas.

## 7. Estado deste checkpoint

Implementado nesta branch:
- identidade KS-P no tipo central de especialistas;
- permissões específicas `security:authorize` e `security:lab-plan`;
- registro no catálogo com descrição explicitamente limitada;
- validação estrutural de autorização, timestamps ISO com fuso, técnicas, ativos incluídos/excluídos, referências de evidência sem segmentos de traversal e escopo exato;
- avaliação de política que nunca autoriza execução;
- normalização de achados com escopo exato, evidências referenciadas, severidade, confiança e prioridade explicável;
- métricas Purple Team determinísticas (true positives, false positives, false negatives, precision, recall e F1) a partir de sinais esperados e observados;
- roteamento central dessas análises com grants de permissão separados (`security:authorize` e `security:inspect`);
- integração com o scanner heurístico local do KS-S para avaliar bundles de código somente em ativos de laboratórios gerados e explicitamente autorizados; evidências são redigidas, recebem hash e permanecem session-only;
- planejamento de Cyber Range vinculado à autorização ativa, proprietário, ativos explicitamente incluídos e duração autorizada, com deny-egress, limites de recursos e execução desativada;
- pré-validação de atestação de isolamento que permanece não confiável sem verificador integrado;
- roteamento das operações locais pelo runtime central com grants por operação;
- avaliação de impacto com negação por padrão para valores desconhecidos;
- testes unitários e de runtime para esses comportamentos, incluindo limites de autorização e referências de evidência malformadas.

## 8. Verificação criptográfica de autorizações (fundação local)

Foi adicionada uma primitiva local de autorização assinada com ECDSA P-256/SHA-256:
- geração de par de chaves com chave privada não exportável;
- assinatura de payload canônico, com domínio e versão explícitos;
- `keyId` derivado por SHA-256 da chave pública;
- verificação de assinatura destacada contra chave pública fornecida separadamente;
- rejeição de alteração de proprietário, escopo, técnicas, validade ou metadados assinados;
- rejeição de autorização expirada/inativa e de codificação de assinatura inválida.

Limite importante: a função recebe a chave pública confiável como parâmetro. Ainda não existe trust store persistente, identidade verificada do signatário, rotação/revogação de chaves ou ledger de aprovações. Portanto, esta primitiva não autentica sozinha a autoridade de um cliente e não libera execução. Ela é uma base criptográfica local, não um fluxo completo de autorização operacional.

## 9. Cadeia local de proveniência de evidências

Foi adicionada uma cadeia de eventos de evidência encadeada por SHA-256:
- eventos com identificador, caso, ator declarado, ação, referência e hash do conteúdo, horário, sequência e hash do evento anterior;
- validação de referências, hashes, IDs únicos, sequência contínua e ordem cronológica;
- verificação de cada hash e vínculo entre eventos;
- suporte a um hash-raiz ancorado separadamente para detectar substituição integral do pacote;
- integração com KS-V para assinar o pacote da cadeia usando ECDSA P-256/SHA-256 e verificar assinatura e integridade com chave pública confiável fornecida separadamente.

Limites: o módulo trabalha com metadados e hashes fornecidos pelo chamador; não lê nem autentica o conteúdo original, não comprova a identidade do ator, não fornece carimbo de tempo confiável e não persiste a cadeia nem guarda a chave pública confiável. A assinatura protege o pacote desde que a chave pública de verificação venha de fonte independente. Sem um hash-raiz guardado em fonte independente, uma cadeia inteira pode ser substituída. Não equivale ainda a uma cadeia de custódia forense operacional.

## 10. Motor explicável de priorização de risco

Foi adicionado `assessPhantomRisk`, uma heurística determinística com score de 0 a 100 e fatores explicitamente apresentados:
- severidade (35%);
- explorabilidade informada (20%);
- exposição do ativo (15%);
- criticidade do ativo (15%);
- sensibilidade dos dados (15%);
- modificador separado para exploração ativa e redução limitada para controles compensatórios.

A confiança do achado é exibida separadamente e não reduz artificialmente a pontuação. O resultado identifica banda de risco, necessidade de revisão humana e ação recomendada. O modelo é próprio do KS-P e **não é CVSS**, não prova explorabilidade e não executa validação ou remediação.

## 11. Hardening adicional deste ciclo

- A criação de plano não aceita apenas IDs arbitrários: exige autorização estruturalmente válida e ativa, do mesmo proprietário, para laboratório gerado.
- Cada ativo do plano precisa estar explicitamente no escopo e não pode estar na lista de exclusão.
- A duração máxima não pode superar o limite total concedido nem o tempo restante até a expiração da autorização.
- A duração do plano não pode exceder o limite da autorização.
- Impactos desconhecidos são negados por padrão.
- Referências de evidência rejeitam segmentos de caminho `.` e `..`; timestamps exigem data/hora ISO com fuso explícito.
- O runtime central continua exigindo grants específicos por operação; não existe executor paralelo no KS-P.

Ainda não disponível em produção:
- migration/RPCs KS-P aplicadas ao Supabase, exposição revisada de `ksi_api` e Edge Function implantada; as propostas SQL passaram por execução e smoke tests em PostgreSQL isolado no CI;
- bucket privado para objetos de evidência, upload/download assinado, verificação de objetos e política de retenção;
- provisionamento de laboratório, worker persistente, sandbox real, isolamento de processo/rede, bloqueio de egress e controlador de cleanup;
- executor dinâmico de DAST/API/mobile/network assessment e simulação adversária sobre ambientes provisionados;
- telemetria defensiva real em tempo contínuo e resposta/recuperação automática; Sentinel ainda fornece somente análise estática heurística nesta integração;
- cadeia de custódia forense completa com ancoragem externa, identidade autoritativa de atores, carimbo de tempo confiável e rotação/revogação operacional de chaves;
- portal de cliente, contratos, GRC e relatórios comerciais operacionais;
- framework de extensões executável e catálogo das 88 especialidades em operação.

A verificação ECDSA P-256, a persistência multi-tenant, o ledger de evidências/detecções e o fluxo de aprovação já existem em código e foram exercitados em banco PostgreSQL descartável no CI; isso não equivale a deploy nem validação de produção.

Nenhum teste ofensivo externo, alteração de produção, deploy, migration remota, serviço pago ou operação destrutiva foi executado.

## 12. Auditoria somente leitura do Supabase

A leitura do projeto Supabase vinculado confirmou:
- projeto ativo e saudável, PostgreSQL 17;
- ainda não existem tabelas próprias de trust store, autorizações KS-P ou evidências KS-P;
- `public.ksi_operation_approvals` existe, mas é um ledger de aprovação de execução STINGER com escopo restrito; não representa autorização de cliente para avaliações Phantom;
- o advisor reporta cinco tabelas com RLS habilitado e sem policies (`ksi_access_requests`, `ksi_operation_approvals`, `ksi_signup_rate_limits`, `stinger_project_memory`, `stinger_tasks`). Isso é compatível com uso server-only, mas exige manter acesso restrito a serviços privilegiados; nenhuma policy pública foi criada;
- o advisor de Auth reporta Leaked Password Protection desativado. Não foi alterado por esta implementação.

Nenhuma migration, SQL remoto, configuração Auth, segredo ou policy foi modificada. A criação de persistência KS-P exige desenho e aprovação próprios, migration versionada, revisão RLS e validação antes de qualquer aplicação.

## 12. Simulação defensiva sintética (execução local determinística)

Foi adicionado um primeiro ciclo executável de validação defensiva que não depende de Docker nem de infraestrutura externa:
- catálogo de cenários sintéticos: autenticação suspeita, anomalia de frequência de API, alteração de integridade e acesso anômalo a dados sintéticos;
- cada cenário produz um evento fictício tipado e compara o sinal esperado com a detecção declarada como habilitada;
- resultados classificam detecção ou falha de detecção e calculam true positives, false positives, false negatives, precision, recall e F1;
- execução exige autorização ativa para laboratório gerado, ativo exato e técnica `detection-validation`;
- operação passa pelo runtime central e exige grants `security:inspect` e `security:authorize`.

Limites explícitos:
- nenhum pacote de rede é enviado; nenhuma API, arquivo, dado ou sistema real é acessado ou alterado;
- nenhuma resposta, contenção ou remediação é executada;
- eventos não são persistidos e não representam telemetria real do Sentinel;
- a presença de um ID de regra habilitada é uma simulação de detecção, não prova que a regra está implantada ou funciona em produção;
- esta etapa valida o fluxo lógico do Purple Team com dados sintéticos, incluindo falsos positivos e detecções perdidas. Não substitui Cyber Range isolado, provisionamento de laboratório, instrumentação real ou teste de ponta a ponta.

A próxima etapa de infraestrutura deve integrar um executor isolado verificável, persistência de eventos/evidências e uma fonte real de telemetria, sem habilitar execução até que o isolamento e as aprovações sejam verificados.


## 13. Checkpoint de implementação — meta intermediária de 50%

**Estimativa atual: 50% do KS-P.** Esta é uma estimativa de implementação e validação do componente, não uma medição de prontidão de produção nem de cobertura das 88 especialidades.

### Entregas concluídas e verificadas neste checkpoint
- Proposta de schema com nove tabelas privadas, RLS habilitado, grants mínimos, chaves estrangeiras compostas por tenant e ledgers de evidência/detecção append-only.
- Doze RPCs estreitas com `SECURITY DEFINER`, `search_path` vazio, owner de migration controlado e execução negada a `anon`.
- Persistência de tenant/case, bootstrap atômico do proprietário, registro/consulta de chave pública P-256, registro de autorização pendente e finalização por recibo do verificador server-side.
- Ledger de evidências com sequência, ator derivado de `auth.uid()`, hash encadeado e replay idempotente.
- Ledger de detecções com vínculo a autorização verificada, ativo dentro do escopo, regra/versão, severidade, confiança, digest e replay idempotente.
- Aprovação de resposta com escopo imutável, separação solicitante/aprovador, decisão aprovada/rejeitada, expiração server-side e leitura pelo bundle do caso.
- API Edge Function autenticada e adaptador server-side para registro de evidências, detecções e aprovações.
- Testes de integração em PostgreSQL descartável cobrindo isolamento entre tenants, proprietário, evidência, JWK, autorização pendente/verificada, bloqueio de detecção antes da verificação, detecção idempotente, bloqueio de autoaprovação, aprovação por segunda pessoa, expiração privilegiada e leitura do estado pelo bundle.
- CI passou em SQL/PostgreSQL, testes automatizados, type-check especializado, Deno Edge Function, contratos STINGER/KS-BT/KS-C e build web no head validado.

### Limites que continuam impedindo considerar o KS-P pronto
- Nenhuma migration, RPC, schema exposto, secret, bucket ou Edge Function KS-P foi aplicada/deployada no Supabase.
- A simulação e o Cyber Range ainda não têm worker/provisionador/sandbox de execução real.
- Nenhuma varredura dinâmica, ataque controlado, contenção ou recuperação real foi executada.
- A atestação de isolamento e a cadeia de custódia ainda precisam de verificação operacional independente.
- O catálogo amplo, o portal comercial e as integrações contínuas permanecem incompletos.

O checkpoint de 50% representa a conclusão de uma base de governança, autorização, persistência, evidências, detecção e aprovação testada localmente. A próxima etapa prioritária é transformar essa base em runtime isolado verificável, sem habilitar execução até que os controles de isolamento e autorização estejam comprovados.
