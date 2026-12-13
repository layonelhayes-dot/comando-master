# Auditoria mestra KSI — 13/12/2026

## Escopo, proveniência e limites

Esta auditoria reconstrói a árvore Git e o histórico de Pull Requests acessíveis do repositório `layonelhayes-dot/comando-master`, diferencia o que está em `main` das propostas em branches e consolida uma base de revisão na PR #62.

**Limite histórico:** a API do GitHub retornou PRs numeradas de #5 a #62. As PRs #1–#4 não aparecem no histórico consultável; portanto, não é possível afirmar que seu conteúdo foi auditado ou reconstruído. O histórico completo de cada commit e cada linha de todos os arquivos ainda exige revisão individual. Esta entrega é uma auditoria ampla com leitura profunda dos contratos e módulos críticos, não uma certificação de leitura linha por linha de todos os arquivos.

**Estado de produção:** nenhuma alteração foi feita no Supabase remoto, nenhum segredo foi alterado no ambiente, nenhuma implantação foi executada e nenhuma PR foi mesclada.

## Reconstrução do histórico

- O `main` analisado tinha 106 arquivos e representava um protótipo reduzido.
- A árvore mais recente da linha de desenvolvimento KSI continha aproximadamente 358 arquivos e incluía o Android wrapper, KS-C, KS-BT sandbox, worker STINGER, KS-3D, especialistas, Edge Function e testes.
- As propostas da PR #54 (KS-P persistência) estavam em outra linha de desenvolvimento. Foram identificados 36 arquivos exclusivos dessa proposta e incorporados à branch consolidada, preservando a versão mais recente dos arquivos compartilhados.
- A PR #62 parte do HEAD de `main` e apresenta 343 arquivos alterados. A maior parte da árvore de desenvolvimento foi copiada por identidade de blobs Git, sem reescrever os arquivos funcionalmente só por reescrever. As correções foram feitas pontualmente onde havia evidência de defeito ou lacuna.

### Linha de PRs consultável

| PRs | Assunto principal |
|---|---|
| #5–#13 | KSI Android/integrações, tarefas duráveis STINGER, Diablo, Multi-IA, segurança, KS-C e autorização de proprietário |
| #14–#17 | Consolidação da arquitetura, especialistas free-first, KS-DB/KS-F e hardening |
| #18–#19 | Auditoria com controle de custo e higiene de configuração pública |
| #20–#28 | Hardening de KS-V, KS-I, KS-S, KS-N, KS-BT, KS-3D, KS-Ts, KS-T e KS-C |
| #29–#32 | Políticas de aprovação STINGER, telemetria, Vault e sessões de projeto |
| #33–#41 | Scanner KS-S, geometria KS-3D, avaliação KS-BT, análise KS-I, triagem KS-T, KS-DB/KS-F e dispatcher fail-closed |
| #42–#47 | Auditoria de fases, integração de especialistas, redesign industrial, correções mobile/Windows e revogação de credenciais |
| #48 | Proposta de reversão de arquivos — precisa ser lida como proposta isolada, não aplicada automaticamente |
| #49–#50 | Histórico de tarefas somente leitura e aprovação de execução vinculada ao SHA exato |
| #51–#55 | KS-DB phase 3, KS-P base, Multi-IA de equipes fixas, persistência KS-P e gerenciador universal de integrações |
| #56–#59 | Experimentos MCS, navegação/hit-testing Android e retirada do MCS com preservação da nanotecnologia conceitual do KS-3D |
| #60–#61 | Recuperação de leases STINGER e criação limitada de módulos backend |
| #62 | Reconstrução consolidada e correções estruturais desta auditoria |

As PRs #5–#61 permaneciam abertas e sem `merged_at` no momento da consulta. Logo, não são código integrado em `main`. A PR #62 também está aberta em draft e não está mesclada.

## Inventário funcional — realidade versus objetivo

| Área | Base existente | Lacuna relevante |
|---|---|---|
| KSI / interface | Aplicação, projetos, sessões, menus e painéis | `index.tsx` é monolítico; UX Android/login precisa de teste real |
| STINGER | Análise/execução GitHub, aprovação, tarefas, checkpoint, worker separado | Worker não está ativo no servidor; limite de arquivos/tamanho; dependências/manifests bloqueados |
| Multi-IA | Orquestração por equipes e rodadas | Antes era roster fixo. PR #62 passa seleção explícita por modo/componente e persiste escolhas; precisa CI e UI-device validation |
| KS-C | Workflows Android, iOS e Windows para wrappers KSI | Não é empacotador genérico arbitrário; iOS/Windows sem assinatura de release |
| KS-BT | Planos, análise de resultados e sandbox Docker isolado | Sandbox não está integrado ao caminho real de execução de produção |
| KS-3D | Editor 3D, malha, transformações, materiais, import/export e primitivas | Geração por texto limitada a famílias primitivas; não gera qualquer objeto complexo |
| KS-T | Avaliação e ranking explicáveis de candidatos | Não há pesquisa/retrieval externo independente totalmente conectado ao fluxo |
| KS-S | Scanner estático e redaction de segredos | Não equivale a DAST ou monitoramento contínuo |
| KS-V | Manifestos, criptografia, export/import e pré-validação | Não é ainda cofre remoto persistente completo |
| KS-I | Métricas locais e análise de latência | Persistência operacional remota depende de migração ausente no banco atual |
| KS-N | Validação de endpoints, DNS, redirects e retry | Validação não substitui execução/monitoramento completo de integrações |
| KS-Ts | Cálculos de receitas, despesas e orçamento | Livro financeiro ainda não tem persistência remota completa |
| KS-F / KS-DB | Contratos, validação e planos de repositório/banco | Núcleos de desenvolvimento; sem adaptadores/infraestrutura operacional completos |
| KS-P | Governança, validação de autorização, simulação, correlação, timeline, relatório e contratos de fila | Persistência privada e APIs da PR #54 ainda são propostas SQL; não há provisionador real de Cyber Range |

## Problemas encontrados e correções incluídas na PR #62

### STINGER e execução

- A recuperação de leases expiradas foi ampliada para encontrar tarefas órfãs mesmo quando o usuário não tem nova tarefa enfileirada. O CI agora observa `stinger-worker/**`.
- O gerador pode criar módulos TypeScript novos diretamente em `supabase/functions/command-center/`, além de `src/`, sem liberar outras Edge Functions, subpastas, manifests, lockfiles ou arquivos sensíveis.
- Foram adicionados testes para caminhos backend permitidos/proibidos.
- Persistem limites intencionais: oito arquivos/execução e 300 KB agregados; ainda não há uma cadeia geral de tarefas complexas em vários lotes com dependências/manifests seguros.

### Multi-IA

- Criado contrato compartilhado de provedores e equipes padrão.
- A seleção explícita pode ser definida por modo e por componente.
- Cliente e backend validam a mesma lista; equipes vazias, duplicadas e provedores desconhecidos são rejeitados.
- A lista selecionada é persistida no snapshot KSI e enviada nas chamadas de colaboração.
- Falha de modelo selecionado continua marcada como falha; não há substituição silenciosa.
- Testes cobrem roster customizado, ordem, disponibilidade, persistência e modo Planejar.

### KS-P

- Arquivos exclusivos da proposta de persistência foram reunidos com o núcleo mais novo, preservando os arquivos compartilhados mais recentes.
- Operações de resposta, fila, correlação, timeline, relatório, confiança de signatário e attestations foram registradas no dispatcher/runtime determinístico com permissões por operação.
- Validação das coordenadas P-256 (base64url) e fingerprint da chave pública foi endurecida.
- Parsers/validadores de datas e índices de correlação receberam guardas após erros de TypeScript na CI.
- A finalização de upload agora consulta primeiro o tamanho de metadados do Storage e recusa arquivos inválidos/acima de 50 MiB antes do download para memória; compara também o tamanho após download.
- **Importante:** o SQL da PR #54 permanece em documentação de proposta. Não foi convertido em migração ativa nem aplicado ao projeto remoto. APIs KS-P não devem ser descritas como serviço de produção até schema, grants, políticas, bucket, pgTAP e segurança operacional serem revisados e implantados com aprovação.

### Deploy e segredos

- Removido workflow antigo de deploy automático de Command Center por push.
- Workflow Supabase agora exige disparo manual, confirmações explícitas de deploy e migrações, branch `main` e environment `production`.
- Rotação automática de `KSI_INTEGRATION_ENCRYPTION_KEY` removida: se a chave existente não estiver disponível, o fluxo falha fechado.
- Preflight usa a saída tabular de `supabase secrets list`, não JSON.
- Só configura secrets ausentes, por arquivo temporário restrito, sem sobrescrever valores existentes.
- Isso reduz o risco, mas a aprovação de revisores do GitHub Environment depende da configuração externa do ambiente e precisa ser confirmada no GitHub.

### KS-C iOS

- O workflow iOS atualiza especificações CocoaPods antes de sincronizar Capacitor, para tratar o erro observado de dependência não encontrada em um índice local desatualizado.
- A execução desta alteração ainda precisa confirmar a correção; não se declara build iOS aprovado até a nova rodada terminar.

## Correção adicional — teclado/login Android (13/12/2026)

Após a reconstrução inicial, foi feita uma revisão específica do fluxo de entrada de texto no WebView Android:

- Os campos de e-mail e senha são inputs React controlados comuns; não estavam marcados como disabled/readOnly e não havia handler local cancelando teclado.
- Os estilos dos campos agora declaram explicitamente seleção de texto e `touch-action: auto`, sem depender de regras globais de gesto.
- Os eventos `focus`, `beforeinput`, `input` e `change` passam a atualizar um diagnóstico visível apenas na tela nativa de login. O diagnóstico mostra somente o estágio e a quantidade de caracteres, nunca o conteúdo digitado.
- O evento `input` também atualiza diretamente o estado React, como caminho adicional de compatibilidade; o `onChange` permanece.
- Falhas assíncronas no listener `onAuthStateChange` agora são capturadas e apresentadas como erro de verificação, em vez de gerar rejeição não tratada.
- O workflow Android configura explicitamente `android:windowSoftInputMode="adjustResize"` na Activity gerada e falha se não conseguir aplicar a configuração.

**Limite da correção:** essas mudanças eliminam ambiguidades de configuração e acrescentam observabilidade, mas ainda não provam que o Samsung SM-A266B recebe eventos IME corretamente. É obrigatório gerar e testar o novo APK no aparelho. O status visual vai distinguir foco sem `beforeinput`, `input` sem `change`, e fluxo completo. Não declarar resolvido até o teste real.

## Supabase remoto: bloqueio de implantação

A inspeção somente leitura do projeto `yhesbpspjprmeuehxwyp` encontrou diferença entre a branch de desenvolvimento e o schema remoto:

- Ausentes do histórico remoto as migrações de bind de aprovação por SHA, primitivas durable worker e eventos operacionais KS-I.
- `ksi_operation_approvals` remoto sem `head_sha`.
- `stinger_tasks` remoto sem `lease_token`.
- `ksi_operational_events` ausente.
- Divergência do identificador/versão da migração de eventos da Multi-IA.

Como a branch não está implantada, isso não prova que o backend atualmente servido esteja quebrado; prova que a branch não pode ser implantada com segurança antes de reconciliar migrações e histórico. Nenhuma migração foi aplicada.

## Riscos que ainda exigem trabalho

1. **Autenticação Android:** o teclado abre no Samsung SM-A266B/Android 15, mas o usuário reportou que as letras não entram no campo. Ainda falta instrumentar eventos IME/WebView e validar em dispositivo real.
2. **Worker STINGER:** exige reconciliação do schema remoto, provisionamento das secrets e ativação controlada; não está ativo só porque o worker existe.
3. **Multi-IA:** ainda precisa validar todos os call-sites/modes e disponibilidade real das chaves; as preferências foram conectadas, mas não há device test completo.
4. **KS-BT:** integrar o sandbox ao caminho de execução real.
5. **KS-C:** generic packaging de projetos arbitrários e assinatura/distribuição de release.
6. **KS-3D:** geração textual complexa além das primitivas.
7. **KS-T:** retrieval externo, comparação de evidências atuais e fluxo de aprovação antes da integração.
8. **KS-S:** análise dinâmica, monitoramento contínuo e resposta.
9. **KS-V:** armazenamento remoto persistente, recuperação e gestão de versões.
10. **KS-I/KS-Ts:** persistência de eventos e livro financeiro.
11. **KS-F/KS-DB:** adaptadores reais, infraestrutura, isolamento, quotas, backups e custos.
12. **KS-P:** revisão independente das RPCs, pgTAP para isolamento/concorrência/replay/revogação, criação versionada de migrations, bucket privado, malware scanning, retenção e provisionamento isolado do Cyber Range.
13. **Segurança global:** rate limiting por usuário, hardening de DNS rebinding/connection pinning, proteção contra senhas comprometidas e revisão de todos os caminhos de credencial.
14. **Arquitetura:** decompor os arquivos centrais grandes (`src/routes/index.tsx` e Edge Function) em módulos testáveis, mantendo contratos e comportamento.
15. **Validação:** ampliar type-check de toda a aplicação, SAST/DAST, testes de UI, instrumentação Android e testes end-to-end multi-componente.

## Evidências de validação

A CI da PR #62 já confirmou em uma das rodadas posteriores às correções:
- Web tests e production build: sucesso.
- Type-check da Edge Function STINGER: sucesso.
- Security scan de histórico (Gitleaks): sucesso.

Atualização após a rodada final do commit 908d62625641d3ae2190f390e25c145ffc534f0e: todos os workflows associados à PR #62 concluíram com sucesso. Web tests/production build, type-check STINGER, template Android KS-C, APK Android, empacotamento iOS não assinado, MSI Windows e varredura Gitleaks foram aprovados. O APK debug foi baixado e a presença de app-debug.apk (7.254.528 bytes) foi verificada; SHA-256: 068674559d5f9550b818d4f402d49be026cbd6d8dbed34437d739134b2fd5039. Isso valida os artefatos e checks automatizados, não autenticação em dispositivo físico, assinatura de release, publicação em lojas ou funcionamento de todos os módulos.

## Estado de entrega

- Base consolidada: branch `ksi/master-reconstruction-2026-12-13`.
- Pull Request: #62 (draft, base `main`).
- Nenhum merge, deploy, migração remota ou alteração de dados de produção.
- Não houve validação em dispositivo físico Android durante esta operação.
- Não se declara conclusão total do ecossistema: esta PR é a base de correção e revisão; os itens acima continuam como trabalho explícito.

## Ordem executável de conclusão — prioridade consolidada

A ordem abaixo considera dependências técnicas, risco de bloquear o uso e a sequência oficial KSI/STINGER/KS-C → KS-BT → KS-T → KS-3D. Um item só pode ser marcado como concluído com evidência de teste correspondente.

| Prioridade | Entrega | Estado / bloqueio |
|---|---|---|
| P0 | Login Android, teclado, foco, toque e redimensionamento | Correção e telemetria adicionadas; aguarda CI e teste no SM-A266B |
| P0 | Regressão de navegação e toque nos painéis principais (KSI, Multi-IA, KS-3D, MCS ausente) | Requer teste integrado em dispositivo; não há prova física nesta sessão |
| P1 | Reconciliar migrações Supabase e schema remoto | Requer aprovação explícita para alteração do banco de produção |
| P1 | Ativar worker STINGER com fila durável, leases, secrets e recuperação | Depende de P1/schema e provisionamento controlado |
| P1 | Validar seleção Multi-IA ponta a ponta, chaves reais, falhas e persistência | Código/testes base presentes; falta validação real de credenciais e todos os fluxos |
| P2 | KS-C: empacotamento de projetos arbitrários, assinatura e proveniência de release | Atual gera wrappers KSI; release assinada e generic packaging pendentes |
| P2 | KS-BT: conectar sandbox isolado ao fluxo real de execução e relatórios | Sandbox existe, integração de produção pendente |
| P3 | KS-T: pesquisa/retrieval externo, evidências atuais e aprovação antes de integrar | Ranking local existe; retrieval completo pendente |
| P3 | KS-3D: geração além de primitivas, edição e testes de modelos complexos | Editor existe; geração textual complexa pendente |
| P4 | Segurança global: rate limiting por usuário, mitigação DNS rebinding/SSRF, proteção de credenciais, SAST/DAST | Revisão/hardening pendentes; sem evidência de exploração confirmada |
| P4 | KS-S e KS-V: monitoramento dinâmico/contínuo, resposta e cofre remoto com recuperação/versionamento | Bases parciais; serviços completos pendentes |
| P5 | KS-I e KS-Ts: persistência operacional e livro financeiro | Dependem de schema aprovado e integração |
| P5 | KS-F e KS-DB: infraestrutura, isolamento, quotas, backup, adaptadores e custo operacional | Fundação de código; produto de infraestrutura ainda não operacional |
| P5 | KS-P: persistência privada, pgTAP, isolamento, retenção e provisionamento de Cyber Range | SQL é proposta; revisão de segurança e aprovação de produção necessárias |
| P6 | Decompor monólitos e ampliar testes E2E/contratos | Refatoração deve ocorrer após estabilizar fluxos críticos para evitar regressões |

**Regra de encerramento:** nenhum módulo recebe status de “pronto” só por compilar ou por ter uma tela. Exigir teste de fluxo real, estados de erro, permissões, persistência, recuperação e validação de segurança. Builds de debug não equivalem a release assinada.
