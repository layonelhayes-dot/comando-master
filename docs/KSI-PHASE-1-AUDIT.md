# KSI — Fase 1: auditoria técnica inicial

**Data:** 2026-12-10  
**Repositório:** `layonelhayes-dot/comando-master`  
**Branch de auditoria:** `ksi/phase1-audit-2026-12-10`  
**Base examinada:** `main` em `ff8e1ef0b9d9dd7c72346bd9de4bb98d89701672`

## 1. Escopo e limites

Esta auditoria registra a primeira varredura do repositório, da documentação, das branches, das Pull Requests e dos workflows. Foi feita por leitura estática do GitHub e dos artefatos disponíveis.

Nenhuma alteração foi feita em `main`; nenhuma PR foi mesclada; nenhum deploy ou alteração em Supabase foi executado. A auditoria não equivale a uma validação completa de runtime nem a testes em hardware físico.

## 2. Metas oficiais

| Componente | Meta |
|---|---:|
| KSI | 95% |
| STINGER | 95% |
| KS-C | 90% |
| KS-BT | 95% |
| KS-3D | 90% |
| KS-T | 95% |
| KS-S | 95% |
| KS-V | 95% |
| KS-I | 95% |
| KS-N | 95% |
| KS-Ts | 90% |
| KS-F | 90% |
| KS-DB | 90% |

Esses valores são metas de conclusão, não percentuais de progresso verificados.

## 3. Estado do repositório

- Repositório público e acessível; branch padrão: `main`.
- A branch `main` ainda contém um `.env` versionado.
- O `.env` examinado contém identificadores, URL e chaves públicas/publishable do Supabase; não foi identificada uma chave service-role nesse arquivo. Mesmo sendo configuração pública de cliente, o arquivo local deve sair do controle de versão e ser substituído por um `.env.example` com placeholders.
- A PR #19 propõe exatamente essa higiene: remoção do `.env`, criação de `.env.example` e atualização do `.gitignore`. A validação de workflow consultada para seu head terminou com sucesso; a PR permanece Draft e não foi mesclada.
- O README de `main` continua genérico e não descreve a arquitetura real da KSI. A PR #14 propõe uma documentação mais adequada.
- Existe `bun.lock`, mas não foi localizado lockfile npm na raiz nem lockfiles dedicados nos wrappers Android/Windows. O workflow usa `npm install`, não instalação estrita baseada em lockfile.
- O workflow da PR #14 executa `npm audit fix` durante a validação. Isso altera a árvore de dependências durante o CI e reduz a reprodutibilidade; a correção de dependências deve ser feita em commit próprio, com lockfile revisado, e o CI deve validar sem modificar dependências.

## 4. Estado das Pull Requests e dependências

Todas as PRs #14 a #41 consultadas estão abertas, em Draft e não mescladas.

| PR | Escopo | Base | Situação observada |
|---|---|---|---|
| #14 | Consolidação de KSI, STINGER e KS-C | `main` | 158 arquivos; mergeable; workflows de validação, segurança e builds consultados concluíram com sucesso. |
| #15 | Núcleo inicial de KS-BT, KS-T, KS-3D, KS-S, KS-V, KS-I, KS-N e KS-Ts | #14 | 30 arquivos; validação de push, segurança e empacotamento consultados concluíram com sucesso. |
| #16 | Fundações KS-DB e KS-F | #15 | 16 arquivos; módulos permanecem `development-only`; para o SHA consultado foram encontrados resultados de Security Scan, mas não uma validação completa equivalente. |
| #17 | Hardening de KS-DB, KS-F, KSI e orquestração STINGER | #16 | 25 arquivos; GitHub reportou `mergeable=false`; workflows de push de validação, segurança e empacotamento consultados concluíram com sucesso. |
| #18 | Proteção contra auditoria agendada com custo externo | `main` | PR independente; Draft. |
| #19 | Remoção de configuração de ambiente versionada | `main` | PR independente; Draft; workflow de validação consultado concluiu com sucesso. |
| #20–27 | Hardening de KS-V, KS-I, KS-S, KS-N, KS-BT, KS-3D, KS-Ts e KS-T | fundação KS-DB/KS-F | PRs Draft empilhadas sobre branches anteriores; requerem validação conjunta de dependências e CI. |
| #28–29 | Hardening de manifesto KS-C e testes da política de aprovação STINGER | fundação KS-DB/KS-F | Draft; dependem da consolidação da cadeia. |
| #30–31 | Hardening adicional de KS-I e KS-V | PRs #21 e #20 | Draft; dependências encadeadas. |
| #32 | Hardening da orquestração central e sessões de projeto | fundação KS-DB/KS-F | Draft; base de #40. |
| #33 | Scanner estático local do KS-S | PR #22 | Draft; depende do hardening do KS-S. |
| #34–37 | Primitivas 3D, avaliação de planos KS-BT, latência KS-I e triagem KS-T | PRs #25, #24, #30 e #27 | Draft; dependências encadeadas. |
| #38–39 | Hardening de entradas SQL do KS-DB e snapshots/planos Git do KS-F | fundação KS-DB/KS-F | Draft; não ativam os módulos em runtime. |
| #40 | Política STINGER deny-by-default | #32 | GitHub reportou `mergeable=false`; workflow de validação e Security Scan de push consultados concluíram com sucesso. |
| #41 | Limites do dispatcher e preservação de módulos desativados | #40 | Mergeable no momento da consulta; validação web e Security Scan concluídos; workflow de empacotamento KS-C ainda estava em execução. |

### Dependências principais

- Cadeia de consolidação: `main → #14 → #15 → #16 → #17`.
- KS-DB e KS-F são desenvolvidos, mas continuam bloqueados para uso operacional até existir driver/adaptador confiável e autorização explícita.
- Hardening de especialistas está distribuído em PRs empilhadas; não se deve mesclar essas PRs isoladamente fora da ordem.
- `#40 → #41` é uma cadeia própria de segurança do STINGER.
- `#18` e `#19` partem diretamente de `main` e precisam ser reconciliadas com a consolidação antes de qualquer integração.

O fato de o GitHub indicar `mergeable=true` não significa que a PR esteja aprovada, testada integralmente ou pronta para merge.

## 5. Arquitetura e capacidade real identificada

### KSI
A documentação da branch de consolidação descreve a KSI como o ecossistema completo. Entretanto, há uma inconsistência documental: `docs/ARCHITECTURE.md` diz que qualquer membro aprovado recebe as mesmas capacidades e que não há papel de proprietário com privilégios exclusivos. Isso conflita com o modelo pessoal/owner-only definido para a KSI. A documentação precisa ser corrigida antes da consolidação.

### STINGER
O núcleo concentra a execução e a orquestração. Há políticas de aprovação, persistência de tarefas e validação de respostas em branches de consolidação/hardening. A política deny-by-default é uma proteção importante, mas precisa ser validada no servidor para todas as ações, e não apenas na interface.

A PR #40 também classifica operações que podem consumir créditos/quota de provedores e solicita confirmação. O comportamento de consentimento e a política server-side devem ser revisados em conjunto para impedir que uma confirmação enviada pelo cliente seja tratada como prova suficiente de autorização em operações sensíveis.

### KS-C
Há wrappers Android e Windows, template Android Capacitor, contratos de manifesto/intake, validação de especificações e workflows de build. A documentação reconhece que ainda falta um runner isolado genérico que faça checkout por SHA imutável, instale dependências e compile projetos externos com controles de segurança.

Builds de CI não comprovam instalação em aparelho físico. Assinatura e distribuição, validação de inicialização, persistência, permissões, armazenamento, retomada e funcionamento offline ainda dependem de validação real.

### Especialistas
A PR #15 implementa oito núcleos determinísticos em TypeScript. As capacidades iniciais são deliberadamente limitadas:

- KS-BT: planeja e avalia resultados/evidências; não executa comandos arbitrários.
- KS-T: avalia evidências fornecidas; não faz pesquisa externa completa nem instala tecnologias.
- KS-3D: gera geometria procedural e exporta OBJ/ASCII STL; não é motor de jogos nem pipeline 3D completo.
- KS-S: normaliza evidências, redige segredos e evolui para heurísticas de scanner estático local; não substitui scanners completos.
- KS-V: cria/verifica manifestos SHA-256 e pré-valida restauração; não fornece armazenamento persistente de backup por si só.
- KS-I: agrega eventos fornecidos e calcula métricas; não coleta telemetria automaticamente.
- KS-N: valida endpoints, permissões e políticas de retry; não provisiona integrações sozinho.
- KS-Ts: calcula lançamentos e limites financeiros locais; não acessa bancos nem movimenta dinheiro.

KS-DB e KS-F têm contratos, validações e planos de operação, mas permanecem `development-only`. Não há execução real de SQL nem operações Git reais habilitadas pelo dispatcher.

## 6. Riscos e pendências prioritárias

1. **Integração de branches:** resolver e documentar a ordem das PRs empilhadas; #17 e #40 estão reportadas como não mergeable.
2. **CI reprodutível:** padronizar lockfiles e instalação estrita; retirar `npm audit fix` do workflow de validação.
3. **Segurança de configuração:** integrar a PR #19 após revisão, retirar `.env` do repositório e conferir variáveis reais diretamente nos ambientes, sem publicar segredos.
4. **Modelo de autorização:** corrigir a divergência documental owner-only e revisar todas as ações mutáveis e que consomem quota no backend.
5. **KS-C:** desenvolver runner isolado de build por SHA, validar artefatos e manter assinatura como etapa separada dependente do owner.
6. **KS-DB/KS-F:** manter bloqueio operacional até existirem adaptadores confiáveis, isolamento, testes e autorização.
7. **Especialistas:** revisar validação de dados não confiáveis, limites, resultados inválidos, overflow e evidências; os hardenings #20–39 precisam ser analisados como cadeia, não apenas por metadados.
8. **Hardware e provedores:** testes físicos, credenciais reais, certificados e validação de inferência são dependências finais do owner.

## 7. Política de custo

A implementação deve priorizar TypeScript, Vitest, Web Crypto, ferramentas locais, PostgreSQL/SQLite quando disponíveis, GitHub Actions dentro das cotas gratuitas e ferramentas open source. Não introduzir serviços pagos obrigatórios. Serviços gratuitos podem ter limites de uso, minutos, armazenamento e quotas.

## 8. Próximas atividades da Fase 1

- Auditar o conteúdo completo dos hardenings #20–39, verificando se cada correção realmente fecha os riscos identificados.
- Revisar os contratos e políticas do STINGER no backend e no dispatcher.
- Conferir a configuração dos workflows, gatilhos e cobertura de caminhos para todas as branches empilhadas.
- Preparar matriz por componente: capacidade implementada, teste existente, evidência de CI, integração pendente e dependência do owner.
- Separar achados confirmados de pontos ainda não verificados.
- Produzir o plano de integração ordenado sem mesclar PRs nem alterar `main`.

**Status desta entrega:** primeira varredura concluída; Fase 1 permanece em andamento. Nenhuma alteração funcional foi aplicada.


## 9. Revisão aprofundada dos 13 componentes

A análise abaixo distingue implementação existente, validação por CI e capacidades que ainda não existem. Nenhum percentual de progresso foi atribuído nesta fase.

| Componente | Capacidades verificadas no código/branches | Limite confirmado e trabalho restante |
|---|---|---|
| **KSI** | Interface React, camada central, autenticação, persistência local, sessões por projeto, integração Supabase, ponte nativa e contratos de capacidades. | Corrigir a divergência entre documentação de permissões gerais e o modelo owner-only. Ainda faltam comprovações físicas de instalação, reinicialização, offline e sincronização. |
| **STINGER** | Dispatcher local, contratos de especialistas, execução via Edge Function, políticas de risco, confirmação de custo, validação de respostas, sessões por projeto e contratos de tarefas/checkpoints. | Revisar autorização server-side de cada ação crítica. A confirmação booleana enviada pelo cliente não deve ser confundida com autorização de uso único, vinculada ao escopo e emitida pelo servidor. Inferência com credenciais reais, retomada automática/worker e testes prolongados não estão comprovados. |
| **KS-C** | Manifesto de aplicativo, intake por SHA completo, detecção de stack, plano de build, template Android, workflows Android/iOS/Windows e proveniência/hash de artefatos. | O intake apenas planeja as etapas: não faz checkout genérico nem compila qualquer repositório de forma isolada. CI produz builds do projeto conhecido; iOS é archive sem assinatura e Windows MSI é unsigned. Instalação física e assinatura/distribuição não foram validadas. |
| **KS-BT** | Criação/validação de planos, resumo de resultados, agrupamento de falhas, avaliação de casos obrigatórios, detecção de resultados duplicados/desconhecidos e limites de entrada. | Não executa testes nem controla runners. Depende de resultados e evidências fornecidos por outros processos. |
| **KS-3D** | Geometria procedural de caixa, esfera, cilindro e cone; validação de malha, coordenadas, faces degeneradas/índices e exportação OBJ/ASCII STL com limites. | Não há pipeline completo de modelagem, importação, materiais PBR, texturas, animação, rigging ou motor de jogos. |
| **KS-T** | Avaliação técnica/econômica/licença/segurança de candidatos fornecidos, ranking, evidências e triagem explicável (shortlist, needs-review, reject, insufficient-data). | Não executa pesquisa externa independente nem verifica por conta própria a atualidade/verdade das evidências e pontuações. A integração continua dependendo de aprovação explícita do owner e implementação pelo STINGER/KS-N. |
| **KS-S** | Normalização de achados, ocultação de credenciais, inspeção de evidências e scanner estático heurístico local com limites de arquivos, bytes e achados. | Scanner baseado em padrões textuais; pode gerar falsos positivos/negativos e não substitui análise AST, SAST especializado, dependências, segredos em histórico ou pentest. |
| **KS-V** | Manifestos SHA-256, validação de caminhos, tamanho/quantidade, detecção de colisões e pré-validação de restauração. | Hash comprova correspondência com o manifesto recebido, não autenticidade do manifesto. Ainda faltam armazenamento durável protegido, versionamento, cópias externas e manifesto assinado/chave de confiança. |
| **KS-I** | Agregação de eventos fornecidos, taxa de sucesso, duração média, gargalos e distribuição de latência p50/p95 por componente/operação. | Não coleta telemetria automaticamente nem mantém histórico durável; qualidade das conclusões depende da origem e integridade dos eventos fornecidos. |
| **KS-N** | Validação HTTPS, hostname/IP público, bloqueio de faixas privadas/reservadas, validação de respostas DNS, cadeia de redirects com limite e retry exponencial. | Não implementa ainda um cliente de integração completo. Quando houver conexão real, será obrigatório vincular a conexão aos IPs validados, revalidar cada redirect e proteger contra DNS rebinding/TOCTOU; validar strings isoladamente não garante a segurança do socket. |
| **KS-Ts** | Registro e validação local de receitas/despesas, valores em centavos, datas, moeda, duplicidade, limites de lote, totais e alertas de orçamento. | Não possui persistência financeira integrada, conciliação, câmbio, conexão bancária, emissão fiscal, faturamento ou movimentação financeira. Moedas diferentes são corretamente impedidas de serem somadas sem câmbio explícito. |
| **KS-DB** | Validação de esquema, identificadores, dialetos PostgreSQL/SQLite, SQL parametrizado, planos de leitura/escrita, limites e contrato de driver. | Dispatcher mantém o módulo desativado. Não existe driver concreto conectado. A verificação de plano SQL é sintática e não deve ser considerada prova suficiente de read-only: antes de ativar, restringir a gramática a planos gerados internamente, vincular aprovação ao plano e usar credenciais/roles do banco com privilégio mínimo. |
| **KS-F** | Validação de repositório/ref/caminho, snapshots, colisões de caminhos, comparação de arquivos, plano de commit e contrato de adaptador Git. | Dispatcher mantém o módulo desativado. Não há adaptador Git concreto para leitura/escrita. A autorização atual do plano é uma estrutura local com booleano `ownerApproved`; antes de ativar, vincular autorização server-side de uso único ao repositório, branch, SHA e diff exatos. |

### Conclusão técnica da matriz

As 10 fundações dos especialistas existem como módulos TypeScript e possuem testes dedicados. Isso é uma base de código real, mas não significa que os 10 componentes estejam prontos para operação autônoma completa. KS-DB e KS-F permanecem corretamente bloqueados. KS-BT, KS-T, KS-S, KS-I, KS-N, KS-Ts e KS-V dependem de fontes, runners, armazenamento ou conectores reais que ainda não estão presentes. KS-3D está limitado a geometria procedural e formatos básicos.

## 10. Auditoria de workflows e resultados de CI

### Workflows encontrados

- `ksi-pr-validation.yml`: valida código web, Edge Function, módulos especialistas, testes Vitest, testes Python do KS-C e build web; inclui compilação do template Android.
- `ks-c-cross-platform.yml`: cria archive iOS sem assinatura e MSI Windows sem assinatura, com hash e manifesto de proveniência.
- `security-scan.yml`: Gitleaks em histórico completo, push, pull request, agenda semanal e execução manual.
- Há workflows separados para APK Android, template nativo e auditoria diária.

### Gatilhos e limites

- Os workflows de validação e empacotamento filtram paths. Alterações apenas em documentação não executam os testes de código; por isso a PR #42, que só altera `docs/KSI-PHASE-1-AUDIT.md`, não tem CI de aplicação esperado.
- Pull requests desses workflows são filtradas para destino `main`. As PRs empilhadas em outras branches dependem dos workflows de `push` em branches `ksi/**`.
- O workflow de validação inclui `src/**`, `supabase/**`, `scripts/**`, `android-wrapper/**`, `ks-c/**` e workflows. O workflow KS-C inclui também `desktop-wrapper/**`.
- O grupo de concorrência usa `cancel-in-progress: true`. Isso economiza minutos gratuitos, mas pode cancelar uma plataforma quando outro commit é enviado à mesma branch; a conclusão deve ser aferida no SHA final, não em uma execução antiga cancelada.
- O workflow executa `npm install` e `npm audit fix` durante a validação. Isso pode alterar a árvore resolvida durante o CI. Para builds reproduzíveis, padronizar lockfiles por pacote e usar `npm ci`/instalação estrita; correções de dependências devem entrar em commits revisados, não como mutação automática do job.
- A presença de `bun.lock` na raiz, combinada com instalação npm e ausência de lockfiles correspondentes em alguns wrappers, exige padronização. Não assumir que o build é reprodutível só porque passou uma vez.

### Resultados observados nos SHAs consultados

- PR #14: validação, segurança e builds consultados com sucesso.
- PR #15: validação, segurança e empacotamento consultados com sucesso.
- PR #16: havia Security Scan para o SHA consultado; não foi localizada evidência equivalente de uma execução completa de validação/empacotamento nesse mesmo SHA.
- PR #17: workflows de validação, segurança e empacotamento consultados com sucesso, mas a PR é reportada como não mergeable.
- PRs #20–39: validação e Security Scan concluídos com sucesso nos SHAs consultados, quando os workflows foram disparados. Builds KS-C não são aplicáveis a todas as mudanças por causa dos filtros de paths.
- PRs #20 e #36: o workflow KS-C apareceu com conclusão geral `failure`, mas a inspeção dos jobs mostrou Windows concluído com sucesso e iOS cancelado; não foi identificada falha de compilação iOS nesses runs. O cancelamento é compatível com a política de concorrência que cancela runs anteriores, não deve ser classificado como defeito de código sem uma execução final completa.
- PR #40: validação e Security Scan de push concluídos com sucesso no SHA consultado; GitHub reporta a PR como não mergeable.
- PR #41: validação e Security Scan concluídos com sucesso; iOS concluiu com sucesso e Windows ainda estava compilando o MSI na última consulta. Portanto, empacotamento multiplataforma da #41 permanece pendente de resultado final.
- PR #42: somente documentação, sem workflow de aplicação disparado pelos filtros atuais.

**CI verde comprova apenas os comandos executados no runner para aquele SHA. Não comprova segurança absoluta, integração de produção, credenciais reais, instalação física, assinatura nem funcionamento contínuo.**

## 11. Grafo de dependências das PRs

A ordem de integração precisa respeitar o grafo abaixo. A sequência é para revisão e eventual consolidação futura; não é autorização para merge.

1. `main → #14 → #15 → #16`: consolidação do núcleo, módulos gratuitos e fundações KS-DB/KS-F.
2. A partir de #16, os hardenings independentes #20–29: KS-V, KS-I, KS-S, KS-N, KS-BT, KS-3D, KS-Ts, KS-T, KS-C e testes da política STINGER.
3. Extensões encadeadas:
   - #30 depende de #21; #36 depende de #30.
   - #31 depende de #20.
   - #33 depende de #22.
   - #34 depende de #25.
   - #35 depende de #24.
   - #37 depende de #27.
4. #38 e #39 são hardenings de KS-DB e KS-F a partir da fundação #16.
5. #32 é hardening do núcleo STINGER/KSI a partir de #16.
6. #40 depende de #32; #41 depende de #40.
7. #17 é outro hardening abrangente sobre #16 e se sobrepõe a alterações posteriores; GitHub reportou divergência/conflito. Não deve ser tratado como predecessor automático de #20–41.
8. #18 e #19 partem de `main` e precisam ser reconciliadas com a linha consolidada antes de integração.
9. #42 é apenas o registro desta auditoria e parte de `main`.

Comparações de refs confirmaram divergência entre a branch-base KS-DB/KS-F e a branch de #17 (25 commits à frente e 6 atrás no compare consultado), e entre a base #32 e a branch de #40 (11 à frente e 2 atrás). O GitHub também reporta #17 e #40 como `mergeable=false`. A causa exata de cada conflito precisa ser resolvida por reconciliação de conteúdo; não tentar merge automático.

## 12. Riscos técnicos priorizados e critérios de bloqueio

| Prioridade | Achado | Condição para liberar |
|---|---|---|
| Crítica | KS-DB ainda não tem driver real e a classificação de SQL read-only é sintática. | Gramática restrita a operações geradas, aprovação vinculada ao plano, role read-only real, driver isolado, testes de autorização e rollback. |
| Crítica | KS-F ainda não tem adaptador real; aprovação local não está vinculada a repositório/ref/diff por token de uso único. | Adaptador confiável, token server-side de uso único e escopo exato, branch protegida, diff auditável e testes de falha. |
| Alta | Autorização crítica do STINGER e consentimento de custo precisam ser consistentes no servidor. | Todas as ações sensíveis com autenticação owner, aprovação server-side escopada quando houver mutação/impacto, trilha de auditoria e teste de bypass direto à Edge Function. |
| Alta | KS-N não pode depender apenas de validação textual de URL. | DNS resolvido e validado em cada conexão/redirect, IP fixado no socket e bloqueio de endereços privados/reservados. |
| Alta | Dependências e CI não são plenamente reprodutíveis. | Lockfiles completos, instalação estrita, sem `npm audit fix` dentro do job de validação. |
| Alta | Runner KS-C genérico ainda é plano, não execução. | Checkout por SHA em ambiente isolado, limites de CPU/memória/tempo, lifecycle scripts controlados, rede restrita, artefatos e proveniência verificáveis. |
| Média | KS-S é heurístico; KS-V não assina manifestos; KS-I não coleta telemetria. | Declarar limites na interface e adicionar ferramentas/armazenamento confiáveis antes de prometer cobertura completa. |
| Média | KS-T e KS-Ts dependem de dados externos/persistência que ainda não estão ligados. | Evidência independente com fonte/data/licença e persistência/auditoria financeira, mantendo aprovações para integrações e ações financeiras. |

## 13. Matriz de dependências externas e trabalho autônomo

### Pode ser feito autonomamente com ferramentas gratuitas

- Revisão e refatoração de código TypeScript/Python/Rust existente.
- Testes unitários, testes de contrato, validações estáticas e documentação.
- Contratos/adaptadores abstratos e simuladores locais.
- Melhorias de lockfiles e workflows em branches isoladas.
- Correções de segurança sem acessar contas ou alterar dados externos.
- Construção de um runner KS-C local/sandbox, desde que não seja exposto a projetos não confiáveis sem isolamento adequado.
- Preparação de relatórios e evidências de CI dentro das cotas gratuitas.

### Depende de acesso/ação do owner e fica para a última etapa do roadmap

- Credenciais de provedores e integrações, sem copiar segredos para repositórios.
- Secrets do GitHub Actions e permissões de instalação do GitHub App.
- Certificados Android/iOS/Windows, perfis de assinatura e contas de publicação.
- Testes físicos em Android, iPhone e Windows real.
- Autorizações para deploy de Supabase/Edge Functions e mudanças de produção.
- Ativação de banco real, adaptador Git com escrita, serviços financeiros ou qualquer integração que possa alterar dados.
- Decisões de privacidade do repositório, rotação de segredos se o histórico indicar exposição e aprovação de merges/releases.

## 14. Critério de encerramento da Fase 1

A Fase 1 será considerada concluída quando todos os itens abaixo estiverem registrados e revisados:

- [x] Repositório, branch principal, árvore, documentação e configuração inicial inspecionados.
- [x] PRs #14–41 inventariadas com bases, heads, escopos e estado de merge.
- [x] Cadeias de dependência e divergências principais identificadas.
- [x] Workflows, filtros de paths, concorrência e resultados de CI consultados.
- [x] Código e limites funcionais dos 13 componentes revisados em nível de módulo.
- [x] Riscos de segurança e condições de bloqueio registrados.
- [x] Matriz de dependências gratuitas/autônomas versus ações do owner registrada.
- [x] Reconciliar a documentação contraditória de permissões/owner-only em uma proposta de alteração (sem mudar políticas de produção).
- [x] Revisar a sobreposição da PR #17 com os hardenings especializados e identificar os arquivos que exigem reconciliação; revisar a sobreposição #32/#40 e definir a sequência de integração.
- [x] Confirmar resultado final do workflow KS-C da PR #41 no SHA final: iOS e Windows concluíram com sucesso; validação e Security Scan também concluíram com sucesso.
- [x] Fechar a auditoria com um plano de integração numerado, sem mesclar PRs.

**Estado desta auditoria:** escopo da Fase 1 concluído. As pendências técnicas encontradas foram registradas como trabalho das fases seguintes ou como dependências finais do owner; elas não impedem o encerramento da fase de auditoria e preparação.


## 15. Proposta de reconciliação documental e ordem de integração

### Divergência owner-only

A documentação de arquitetura na branch de consolidação contém uma afirmação de que todo membro aprovado recebe as mesmas capacidades e que não existe papel de proprietário/administrador. Isso contradiz o requisito operacional estabelecido para a KSI, que é de uso pessoal e controle exclusivo do owner.

**Decisão de documentação recomendada:** substituir essa afirmação por um modelo owner-only: autenticação identifica o usuário proprietário; permissões são concedidas por capacidade e escopo; nenhuma entrada de outro usuário deve conceder acesso por simples cadastro/aprovação; ações sensíveis continuam exigindo autorização específica. Esta é uma recomendação documental/arquitetural, não uma mudança de política aplicada em produção.

### Sobreposição da PR #17

A PR #17 não deve ser mesclada como bloco único antes da cadeia de hardenings especializados. Ela altera áreas que também foram evoluídas por PRs posteriores, incluindo:

- `src/lib/specialists/ks-v.ts` e `src/test/ks-v.test.ts` — sobreposição com #20 e #31.
- `src/lib/specialists/ks-db.ts` e `src/test/ks-db.test.ts` — sobreposição com #38.
- `src/lib/specialists/ks-f.ts` e `src/test/ks-f.test.ts` — sobreposição com #39.
- `src/lib/ks-c/app-manifest.ts` e `src/test/ks-c-native-spec.test.ts` — sobreposição com #28.
- `src/lib/specialists/registry.ts` — sobreposição com extensões de capacidades de KS-BT e KS-T (#35 e #37).
- `src/lib/command-executor.ts`, `src/lib/ksi-persistence.ts`, `src/lib/ksi-project-key.ts`, `src/lib/ksi-project-sessions.ts`, `src/lib/stinger-response-guard.ts` e `supabase/functions/command-center/task-orchestration.ts` — áreas que também receberam evolução na PR #32.
- `src/lib/specialists/index.ts` e contratos/registro de especialistas — precisam ser comparados com o dispatcher atual e com a proteção da #41.

A estratégia segura é preservar as melhorias únicas da #17, mas reconstruir uma branch de integração sobre a cadeia canônica #14 → #15 → #16, escolhendo uma única versão final de cada arquivo sobreposto e executando novamente os testes. Não fazer merge de #17 e depois tentar corrigir colisões às cegas.

### Sobreposição das PRs #32 e #40

A comparação das branches mostra divergência e a PR #40 está reportada como não mergeable. Os arquivos sobrepostos confirmados são:

- `.github/workflows/ksi-pr-validation.yml`
- `src/lib/command-executor.ts`

A #32 é a base funcional de orquestração; a #40 acrescenta a política deny-by-default e consentimento de custo. A integração deve preservar as mudanças de orquestração da #32 e aplicar por cima as proteções da #40, resolvendo manualmente esses dois arquivos e repetindo testes de Edge Function, executor, consentimento e fluxo de tarefas. A #41 só deve seguir após #40 reconciliada e validada.

### Ordem de integração recomendada para as fases posteriores

1. Revisar #14 e validar a consolidação do núcleo antes de incorporar #15.
2. Integrar #15 e depois #16, mantendo KS-DB/KS-F bloqueados.
3. Reconciliar #18 e #19 com a linha consolidada; priorizar higiene de ambiente da #19 e revisar a finalidade/custo da #18.
4. Construir uma branch de integração dos especialistas a partir de #16: #20–29, #38 e #39; resolver os overlaps da #17 por seleção de alterações, não por merge integral.
5. Incorporar extensões em ordem: #30 → #36; #31; #33; #34; #35; #37, sempre respeitando suas bases declaradas.
6. Incorporar a orquestração #32 sobre a mesma linha consolidada; preservar as melhorias exclusivas de #17 após comparação.
7. Reconciliar #40 sobre #32 nos dois arquivos conflitantes; validar política server-side e consentimento de custo.
8. Incorporar #41 sobre #40 reconciliada; repetir CI completo e manter KS-DB/KS-F desativados.
9. Revisar a PR #42 como documentação da auditoria; ela não precisa ser mesclada para que a Fase 1 seja considerada concluída.
10. Só depois de CI completo e revisão das diferenças, apresentar ao owner a lista final de PRs prontas para aprovação. Nenhum merge automático está autorizado.

## 16. Encerramento da Fase 1

A Fase 1 foi concluída como fase de auditoria e preparação. O resultado é uma linha de base documentada para os 13 componentes, inventário das PRs, mapa de dependências, avaliação dos workflows, riscos de ativação, necessidades de owner e sequência recomendada de integração.

Isso **não** significa que os componentes atingiram suas metas de 90%/95%, que as PRs foram integradas, ou que a KSI está pronta para produção. Significa que a auditoria necessária para iniciar a execução organizada da Fase 2 foi concluída.

A execução da Fase 2 deverá começar pela integração controlada da linha canônica, mantendo `main` intacta e sem ativar operações reais de KS-DB/KS-F.
