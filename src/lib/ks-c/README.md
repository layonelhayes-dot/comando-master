# KS-C — KSI Capacitor / Cross-platform Packaging

## Identidade oficial

KS-C é o pipeline de empacotamento multiplataforma do ecossistema KSI. Ele recebe projetos desenvolvidos pelo STINGER e publicados no GitHub e os transforma em aplicativos instaláveis para os alvos suportados.

**KS-C não é o agente de desenvolvimento e não é o construtor que interpreta requisitos e escreve a aplicação.** Essa responsabilidade pertence ao STINGER.

## Responsabilidades

1. Receber repositório e referência Git imutável (commit SHA).
2. Fazer checkout isolado e validar a origem do projeto.
3. Detectar/validar o projeto web e instalar dependências de forma controlada.
4. Compilar os assets web.
5. Preparar o container nativo e sincronizar Capacitor.
6. Adicionar os plugins nativos necessários e validar permissões.
7. Executar o workflow de build da plataforma.
8. Verificar artefato, metadados, hash e vínculo com o commit de origem.
9. Disponibilizar o pacote e logs sanitizados à KSI/STINGER.

## Matriz de plataformas

| Plataforma | Base de empacotamento | Saída CI |
|---|---|---|
| Android | Capacitor Android | APK debug + AAB debug; release assinado depende de keystore protegido |
| iOS | Capacitor iOS + Xcode | XCArchive sem assinatura; IPA assinado depende de certificado e provisioning profile |
| Windows | Tauri 2 + Rust | MSI sem assinatura; assinatura Authenticode depende de certificado do proprietário |

Capacitor suporta oficialmente Android e iOS. Windows usa uma camada desktop separada baseada em Tauri 2; isso não é suporte nativo oficial do Capacitor.

## Arquitetura de suporte

O runtime, SDK, módulos, bridge e APIs nativas presentes no repositório podem ser aproveitados como infraestrutura compartilhada dos aplicativos KSI. Eles não alteram a identidade principal do KS-C: receber código do GitHub e produzir pacotes por plataforma.

O projeto Android nativo baseado em JSON e a interface experimental chamada App Builder são protótipos existentes. Eles devem permanecer isolados e preservados durante a transição, mas não substituem nem redefinem o fluxo canônico STINGER → GitHub → KS-C.

## Estado comprovado no repositório

- Há configuração Capacitor e workflow para build Android híbrido.
- Há workflow e template Kotlin para build Android nativo experimental.
- O contrato de build e os manifests aceitam agora hybrid, native-android, ios e windows.
- O workflow `.github/workflows/ks-c-cross-platform.yml` compila o projeto Capacitor iOS em runner macOS e gera um XCArchive sem assinatura.
- O adaptador `desktop-wrapper/` usa Tauri 2 e gera MSI Windows por workflow dedicado.
- O workflow Android gera APK e AAB debug, verifica identidade e Activity do APK e publica um manifesto JSON de proveniência com commit de origem, plataforma, variante, package ID e SHA-256 de cada artefato.
- Os builders Android nativo, iOS e Windows também publicam manifestos de proveniência e hashes SHA-256 dos artefatos gerados.
- A integração genérica que recebe qualquer projeto criado pelo STINGER, fixa o commit SHA e despacha o alvo correto ainda precisa ser concluída e validada ponta a ponta.

## Regras de segurança

- Nunca construir a partir de uma branch mutável sem registrar o SHA resolvido.
- Nunca alterar a branch de origem durante o build.
- Nunca embutir tokens, secrets de backend, certificados ou chaves de assinatura em código ou assets.
- Usar secrets protegidos do CI apenas no job que realmente precisa deles.
- Registrar hash do artefato, plataforma, variante, application/package ID e commit de origem.
- Sanitizar logs antes de exibi-los.
- Manter builds debug e release separados; publicação e assinatura release exigem controles próprios.

## Critério de conclusão

O KS-C só será considerado integrado quando receber um commit real do STINGER, produzir os artefatos de cada plataforma suportada, verificar os metadados e devolver resultados rastreáveis. Build verde isolado de template não comprova o fluxo completo. A CI de plataforma atual empacota a aplicação KSI deste repositório; a ingestão genérica de qualquer repositório/commit criado pelo STINGER, com callback de artefato para a KSI, continua sendo uma etapa de integração distinta.

A meta de consolidação definida pelo proprietário é **95% de capacidade implementada, integrada e validada**. Os 10% finais dependem de validação prática com certificados, contas e dispositivos reais.
