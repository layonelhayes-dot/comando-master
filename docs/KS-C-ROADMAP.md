# KS-C — Roadmap do pipeline de empacotamento multiplataforma

**Produto:** KSI — Kinetic Solutions Interface  
**Componente:** KS-C — KSI Capacitor  
**Responsabilidade:** receber projetos criados pelo STINGER no GitHub e gerar pacotes nativos por plataforma.

KS-C não é responsável por interpretar requisitos nem por escrever a aplicação. O STINGER desenvolve e publica o código; KS-C empacota, compila, valida e entrega os artefatos.

## 1. Ingestão GitHub e rastreabilidade
**Objetivo:** receber proprietário/repositório, branch/tag e commit SHA. Resolver refs mutáveis para SHA imutável, validar permissões, fazer checkout isolado e registrar a origem de cada build. O pipeline não deve alterar o repositório de origem.

**Estado atual:** contrato de intake tipado e testado em `src/lib/ks-c/intake.ts`; exige repositório proprietário/nome, SHA completo de 40 caracteres, metadados válidos e compatibilidade entre stack detectada e plataforma. Gera um plano determinístico de etapas, sem executar checkout ou build.

**Pendências:** conectar o contrato a um runner isolado que faça checkout real por SHA; validar manifests e scripts de instalação; preparar ambientes por plataforma; executar compilação real de projetos externos; validar e devolver artefatos com proveniência vinculada ao commit.

## 2. Android — Capacitor
**Objetivo:** compilar o projeto web, sincronizar com Capacitor Android e gerar APK/AAB.

**Estado após a Fase 3:** existem builds debug de APK e AAB por Capacitor; o template Kotlin/JSON permanece isolado. O contrato KS-C reconhece os alvos hybrid, native-android, iOS e Windows. A ingestão genérica de qualquer repositório do STINGER ainda é uma integração posterior.

**Pendências:** pipeline genérico por SHA, detecção/validação de framework, gestão de dependências, APK debug, AAB/release assinado, plugins por aplicativo, metadados e testes de instalação/atualização.

## 3. iOS — Capacitor + Xcode

A automação de CI para iOS e Windows foi adicionada na Fase 3; o runner iOS compila pelo workspace do CocoaPods e os resultados dos runners desta branch determinam a validação de código. Assinatura e instalação física permanecem reservadas à etapa operacional final.
**Objetivo:** compilar o projeto web, adicionar/sincronizar Capacitor iOS e produzir archive/IPA.

**Estado após a Fase 3:** workflow macOS/Xcode criado; @capacitor/ios instalado; gera XCArchive sem assinatura e valida bundle ID. O adaptador usa os plugins Capacitor para dispositivo, rede, câmera, arquivos, Preferences e notificações.

**Pendências operacionais:** certificados, provisioning profiles, assinatura, exportação IPA e testes em simulador/dispositivo. Certificados e chaves permanecem em secrets protegidos.

## 4. Windows — adaptador desktop
**Objetivo:** empacotar o projeto web como aplicativo Windows instalável.

Capacitor não oferece Windows como plataforma oficial do núcleo. O KS-C deve implementar um adaptador explícito, avaliando Tauri ou Electron. A integração comunitária Electron/Capacitor pode ser considerada, mas não deve ser confundida com suporte oficial.

**Estado atual:** Tauri 2 com shell Rust e bridge KSIHost implementada. O adaptador Windows já oferece identificação básica do dispositivo, estado de rede, armazenamento chave/valor persistido no diretório privado do app, leitura/escrita de arquivos locais e captura de câmera via MediaDevices. Notificações usam a API Web do Windows WebView e só permanecem agendadas enquanto o aplicativo está em execução; ainda não equivalem a notificações nativas persistentes. O workflow Windows gera MSI sem assinatura e registra SHA-256.

**Pendências operacionais:** assinatura Authenticode, validação do instalador e das permissões em Windows físico, notificações nativas persistentes, testes de câmera em hardware real e paridade documentada com Android/iOS.

## 5. Plugins e capacidades nativas
**Objetivo:** habilitar plugins adequados a cada plataforma, com matriz de compatibilidade e permissões.

**Pendências:** catálogo por plataforma, verificação de versões, permissões declarativas, adaptadores equivalentes Android/iOS/Windows quando existirem, bloqueio de APIs indisponíveis e testes de compatibilidade.

O runtime, SDK e bridge KS-C existentes podem ser reutilizados como camada de suporte, mas não substituem a função de empacotamento.

## 6. Segurança, assinatura e cadeia de suprimentos
**Pendências:**
- Checkout imutável e ambiente isolado por build.
- Validação de dependências e scripts de instalação.
- Segredos de servidor fora do bundle e do binário.
- Chaves de assinatura protegidas e limitadas ao job.
- Separação de debug/release.
- Hash SHA-256 e metadados de origem do artefato.
- Logs sanitizados, limites de tempo e tamanho.
- Confirmação explícita para publicação/distribuição e operações críticas.

## 7. Feedback de build para STINGER
**Objetivo:** devolver status, logs sanitizados, falhas, artefatos e commit de origem. STINGER deve conseguir corrigir o projeto na branch isolada e solicitar novo build sem perder rastreabilidade.

## 8. Protótipos existentes — preservar durante a transição
O template Kotlin/Android Views e o gerador declarativo por JSON são protótipos de build nativo presentes no repositório. Não devem ser apagados sem inventário, testes de regressão e plano de migração. Eles não são o fluxo canônico de empacotamento de projetos desenvolvidos pelo STINGER.

## Critérios de conclusão do KS-C
- Receber projeto real publicado pelo STINGER no GitHub.
- Fixar e registrar commit SHA imutável.
- Gerar APK/AAB Android com Capacitor.
- Gerar IPA/archive iOS em runner macOS com Xcode.
- Gerar instalador Windows por adaptador desktop escolhido.
- Validar assinatura, metadados, hash e origem dos artefatos.
- Devolver logs e resultados ao STINGER.
- Testar instalação, atualização e execução em dispositivos/ambientes reais.

A meta é **90% de capacidade implementada, integrada e validada**. Os 10% finais ficam reservados à validação prática com contas, certificados, dispositivos e distribuição reais.
