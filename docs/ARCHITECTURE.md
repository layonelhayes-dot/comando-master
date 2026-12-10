# Arquitetura funcional do ecossistema KSI

A toolchain de desenvolvimento e build é composta por Vite, TanStack Start, React, Tailwind CSS e Nitro usando integrações oficiais. O runtime, o build e os artefatos não dependem de um editor ou serviço externo de criação de aplicativos.

## 1. Identidade dos componentes

A KSI é o ecossistema completo: o ambiente central onde residem a infraestrutura, os sistemas, os agentes, os módulos e as ferramentas. A arquitetura reúne 13 elementos estruturais: a própria KSI e 12 partes especializadas. Nem toda parte é um agente; cada uma possui limites e responsabilidades próprios.

### KSI — Kinetic Solutions Interface
**Identidade:** o ecossistema completo e sua casa central. A KSI reúne, integra e governa todas as partes; não é apenas um agente, módulo ou interface isolada.

- Hospeda a experiência integrada e a comunicação entre os componentes.
- Gerencia autenticação e aprovação de acesso.
- Oferece persistência, contexto, serviços e integrações.
- Mantém políticas de segurança e confirmação de operações críticas.
- Fornece a base para extensões e plugins.

**Modelo de acesso:** owner-only. A KSI é de uso exclusivo do proprietário. Autenticação identifica o owner; nenhuma conta adicional recebe acesso automaticamente por cadastro ou aprovação genérica. Permissões devem ser concedidas por capacidade e escopo, e operações sensíveis exigem autorização específica, validada no servidor. Não existe compartilhamento implícito do núcleo ou da propriedade intelectual.

### STINGER — comando master e agente de engenharia
**Identidade:** agente de desenvolvimento de software e orquestração.

- Interpreta objetivos e transforma pedidos em planos executáveis.
- Explora repositórios e entende bases de código existentes.
- Cria, edita, testa e corrige aplicações.
- Gerencia dependências, configurações e integrações.
- Opera GitHub por branches isoladas e Pull Requests.
- Diagnostica falhas de CI e conduz ciclos de correção.
- Entrega ao KS-C a referência GitHub do projeto que desenvolveu.

STINGER não deve inserir credenciais privadas em código, APKs, bundles, logs ou histórico de conversa. Segredos permanecem no servidor/cofre. Operações críticas, destrutivas ou de produção exigem confirmação explícita.

### KS-C — KSI Capacitor / pipeline de empacotamento multiplataforma
**Identidade:** componente responsável por receber projetos desenvolvidos pelo STINGER e publicados no GitHub e transformá-los em aplicativos instaláveis para plataformas de destino.

Responsabilidades:

- Receber repositório, branch/tag ou SHA imutável publicado pelo STINGER.
- Obter e validar o código-fonte sem alterar a branch de origem.
- Detectar/validar o projeto web e instalar dependências de forma controlada.
- Gerar os assets web e preparar o container nativo.
- Integrar Capacitor, plataformas e plugins nativos compatíveis.
- Gerar, verificar e disponibilizar artefatos de build.
- Manter configurações, identificadores, certificados e assinaturas por aplicativo/ambiente.
- Reportar falhas e evidências para que STINGER possa corrigir o projeto e solicitar novo build.

**Alvos de distribuição:**

| Plataforma | Tecnologia-base | Artefato esperado |
|---|---|---|
| Android | Capacitor Android | APK / AAB |
| iOS | Capacitor iOS + Xcode | IPA / archive de distribuição |
| Windows | Adaptador desktop próprio, como Tauri ou Electron | Instalador / pacote Windows |

Capacitor oferece suporte oficial a Android e iOS. Windows não é um alvo oficial do núcleo Capacitor; exige um adaptador desktop compatível. Electron possui integração comunitária com Capacitor, e Tauri é uma alternativa de empacotamento desktop. Cada alvo precisa de workflow, toolchain, assinatura e testes próprios.

KS-C **não é o agente que cria a aplicação**. STINGER é responsável pela autoria do código. Um editor/gerador declarativo experimental que exista no repositório não redefine a identidade do KS-C nem substitui o fluxo canônico STINGER → GitHub → KS-C.


### KS-BT — KSI Build & Test
**Identidade:** sistema de testes, diagnóstico e validação.

- Define planos e casos de teste funcionais, de integração, API, banco, regressão, desempenho e estabilidade.
- Reconcilia resultados recebidos com os casos obrigatórios e identifica ausências, duplicidades e falhas.
- Produz evidências, relatórios e critérios objetivos de aprovação.
- A execução de testes em projetos não confiáveis exige runner isolado; avaliar resultados fornecidos não equivale a executar testes.

### KS-3D — KSI 3D
**Identidade:** sistema de criação e processamento de recursos tridimensionais.

- Gera e valida geometrias e malhas.
- Importa, transforma e exporta formatos 3D compatíveis.
- Evolui para materiais, texturas, animação e pipelines 3D conforme ferramentas disponíveis.
- Não é, por si só, um motor completo de jogos.

### KS-T — KSI Transformium
**Identidade:** pesquisa e avaliação de tecnologias externas.

- Investiga sites, plugins, interfaces, bibliotecas, ferramentas e tecnologias.
- Avalia utilidade, compatibilidade, custo, licença, segurança, manutenção e potencial de integração.
- Registra fontes, datas, evidências, limitações e recomendações.
- Não instala nem incorpora recursos automaticamente: a aprovação do owner precede a integração pelo STINGER.

### KS-S — KSI Sentinel
**Identidade:** segurança e monitoramento operacional.

- Analisa código, configurações, dependências, permissões e evidências de segurança.
- Detecta e classifica riscos, protege credenciais e acompanha sinais operacionais.
- Produz achados rastreáveis e recomendações de correção.
- Scanners heurísticos são indicadores e não substituem SAST/DAST, análise de dependências ou pentest.

### KS-V — KSI Vault
**Identidade:** proteção da propriedade intelectual e preservação de ativos.

- Organiza versões, documentos, códigos, manifestos e históricos.
- Verifica integridade por hash e prepara planos de backup/restauração.
- Evolui para armazenamento protegido, cópias externas, assinatura e recuperação verificável.
- Não declara autenticidade apenas porque um hash confere; a origem e a assinatura também precisam ser verificadas.

### KS-I — KSI Intelligence
**Identidade:** inteligência operacional e análise de dados.

- Consolida métricas, indicadores, eventos e resultados fornecidos pelos demais sistemas.
- Analisa desempenho, gargalos, tendências e riscos.
- Produz relatórios, previsões e recomendações explicáveis.
- Não executa operações nem presume coleta automática quando não existe telemetria integrada.

### KS-N — KSI Nexus
**Identidade:** conectividade, comunicação e integração.

- Gerencia contratos de API, endpoints, autenticação, filas e comunicação entre sistemas.
- Define políticas de timeout, retry, limites, observabilidade e tratamento de falhas.
- Valida destinos e permissões antes de qualquer conexão.
- Conexões reais devem revalidar DNS e redirects e vincular o IP validado ao socket para evitar DNS rebinding e TOCTOU.

### KS-Ts — KSI Treasury
**Identidade:** gestão financeira e econômica do ecossistema.

- Registra custos, receitas, despesas, créditos, assinaturas e consumo de recursos.
- Calcula orçamento, rentabilidade, limites e projeções.
- Produz relatórios econômicos por projeto e período.
- Operações bancárias, pagamentos, transferências e alterações financeiras externas exigem autorização explícita.

### KS-F — KSI Forge
**Identidade:** gestão de projetos, código-fonte e versionamento.

- Organiza repositórios, branches, commits, tags, releases e artefatos.
- Compara snapshots, valida caminhos e prepara planos de alteração.
- Mantém rastreabilidade entre requisitos, alterações, testes e versões.
- Escritas reais em Git exigem adaptador isolado e aprovação server-side de uso único vinculada ao repositório, branch, SHA e diff exatos.

### KS-DB — KSI Database
**Identidade:** infraestrutura e gestão de bancos de dados.

- Modela esquemas, tabelas, índices, relações e migrações.
- Prepara consultas parametrizadas, políticas de acesso, backup e recuperação.
- Suporta PostgreSQL e SQLite por adaptadores específicos.
- Execução real permanece bloqueada até existir driver concreto, isolamento, role de privilégio mínimo e autorização vinculada ao plano exato. Uma classificação sintática de SQL como leitura não garante ausência de efeitos colaterais.

### Relação entre as partes

- KSI fornece o ambiente central, a governança, a identidade, as permissões e a integração do ecossistema.
- STINGER planeja e executa mudanças técnicas autorizadas; os demais sistemas fornecem capacidades especializadas ou infraestrutura.
- KS-T pesquisa e recomenda; o owner aprova; KS-N estrutura a conexão; STINGER implementa; KS-BT e KS-S ajudam a validar; KS-V preserva os ativos e KS-I analisa os resultados.
- KS-F administra o ciclo de código e KS-DB administra dados. Ambos permanecem bloqueados para escrita/execução real até os controles de segurança descritos serem implementados e testados.

## 2. Fluxo canônico de ponta a ponta

1. Usuário solicita um aplicativo ou alteração.
2. STINGER analisa requisitos, planeja e implementa o projeto.
3. STINGER executa testes e publica as alterações em uma branch GitHub.
4. STINGER entrega ao KS-C o repositório e uma referência imutável (commit SHA).
5. KS-C valida a origem, o commit, as dependências e a configuração de build.
6. KS-C compila os assets web e prepara o alvo de plataforma solicitado.
7. KS-C gera o artefato nativo, executa verificações e publica o resultado.
8. Se houver falha, KS-C devolve logs sanitizados e evidências ao STINGER.
9. STINGER corrige o código na branch isolada e solicita novo build.
10. KSI apresenta o estado, as evidências e os artefatos ao usuário.

O pipeline nunca deve escrever de volta no repositório de origem nem alterar a branch principal como efeito colateral de um build.

## 3. Limites técnicos por plataforma

### Android
- Build em runner Linux ou Windows com JDK, Android SDK e Gradle.
- Capacitor sincroniza o bundle web com o projeto Android.
- Saídas: APK para instalação direta e AAB para distribuição compatível.
- Assinatura release somente com secrets protegidos.

### iOS
- Build exige macOS e Xcode.
- Capacitor sincroniza o bundle com o projeto iOS.
- Saída: archive/IPA conforme configuração de assinatura e distribuição.
- Certificados, provisioning profiles e credenciais Apple nunca entram no repositório ou no bundle web.

### Windows
- O pipeline deve escolher explicitamente um adaptador desktop, sem fingir que o target é Capacitor oficial.
- Tauri ou Electron precisam de workflow, dependências, permissões e validação próprios.
- A saída deve ser um instalador ou pacote Windows assinado quando a distribuição exigir.

## 4. Segurança e isolamento

- Repositório e commit devem ser explicitamente selecionados e validados.
- Builds devem usar checkout imutável por SHA e diretório isolado.
- Não executar scripts arbitrários sem limites; revisar lifecycle scripts, dependências e permissões.
- Segredos de assinatura e APIs devem ser injetados somente no job/ambiente necessário.
- Segredos de servidor nunca podem ser embutidos em assets web ou binários.
- Artefatos devem ter hash, metadados de origem e vínculo com o commit.
- Builds de release, publicação e alterações em infraestrutura exigem confirmação apropriada.
- Logs e erros devem ser sanitizados antes de voltar ao STINGER ou à interface.

## 5. Critérios de evolução

As metas são avaliadas separadamente:

- **KSI — 95%:** ambiente central, identidade owner-only, governança, persistência, segurança, comunicação e integração de todo o ecossistema.
- **STINGER — 95%:** planejamento, engenharia, orquestração, execução autorizada, GitHub, APIs, testes, diagnóstico, reparo e retomada.
- **KS-C — 90%:** ingestão por SHA, build reproduzível, Capacitor, Android/iOS, adaptador Windows, plugins, artefatos e validação.
- **KS-BT — 95%:** planos, execução isolada, cobertura, evidências, regressão e validação.
- **KS-3D — 90%:** geometria, malhas, formatos, materiais e pipelines 3D compatíveis.
- **KS-T — 95%:** pesquisa, fontes atuais, avaliação técnica/econômica/legal, compatibilidade e recomendação.
- **KS-S — 95%:** análise estática, dependências, segredos, monitoramento e resposta a riscos.
- **KS-V — 95%:** preservação de IP, versões, integridade, backups protegidos e restauração.
- **KS-I — 95%:** métricas, telemetria, histórico, análise, gargalos e recomendações.
- **KS-N — 95%:** APIs, autenticação, conexões seguras, filas, resiliência e observabilidade.
- **KS-Ts — 90%:** custos, receitas, créditos, assinaturas, orçamento e rentabilidade.
- **KS-F — 90%:** projetos, repositórios, versionamento, commits, releases e rastreabilidade.
- **KS-DB — 90%:** esquemas, consultas, migrações, permissões, armazenamento, backup e recuperação.

A integração também precisa ser verificada: STINGER entrega um commit válido; KS-C produz o pacote desse mesmo commit; falhas retornam ao STINGER sem perda de rastreabilidade.

## 6. Estado atual versus objetivo

A implementação existente contém um workflow Android híbrido, infraestrutura de build Android e um protótipo separado de geração de app nativo a partir de especificação JSON. Isso não prova, por si só, que o fluxo genérico de qualquer repositório produzido pelo STINGER esteja completo.

A tipagem atual de build e a interface de build ainda estão centradas em Android (hybrid e native-android). O pipeline iOS e o adaptador Windows ainda precisam ser implementados e validados. Nenhuma dessas plataformas deve ser marcada como concluída antes de workflows reais e evidências de artefatos.

Percentuais só devem ser atualizados após auditoria de código e evidências. As metas oficiais por elemento são as listadas acima; elas representam objetivos, não progresso já comprovado. Os percentuais finais dependem de evidências reais, incluindo testes práticos com contas, certificados, dispositivos e infraestrutura quando aplicável.
