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
