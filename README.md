# KSI — Kinetic Solutions Interface

**KSI — Kinetic Solutions Interface // Plataforma integrada de desenvolvimento e execução**

KSI é o ecossistema tecnológico completo — o ambiente que reúne ferramentas, modelos de IA, APIs, integrações, infraestrutura e componentes. O STINGER é o operador central que utiliza esses recursos para conversar, pesquisar, analisar, desenvolver, criar mídias, testar, corrigir e executar operações autorizadas. O KS-C é o componente especializado em empacotamento e integração nativa.

## Arquitetura do ecossistema

- **KSI:** ecossistema completo, como um prédio tecnológico que reúne todos os recursos disponíveis.
- **STINGER:** operador central do ecossistema. Coordena ferramentas, modelos e serviços disponíveis na KSI para executar diferentes tipos de trabalho, não apenas programação.
- **KS-C:** empacotamento e integração nativa. Converte projetos compatíveis em pacotes para as plataformas suportadas.

O fluxo operacional é: **usuário → STINGER utiliza os recursos da KSI → projeto desenvolvido e validado → KS-C empacota e integra nativamente quando necessário → produto entregue**. Android e iOS usam Capacitor; Windows exige um adaptador desktop. O pipeline genérico para projetos arbitrários ainda está em consolidação.

Consulte [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) para responsabilidades e limites de segurança, [docs/KSI-MASTER-ECOSYSTEM-AUDIT-2026-12-11.md](docs/KSI-MASTER-ECOSYSTEM-AUDIT-2026-12-11.md) para a auditoria-mestre atual e [docs/KSI-CONSOLIDATION-STATUS.md](docs/KSI-CONSOLIDATION-STATUS.md) como registro histórico da consolidação inicial.

## Aplicativo Android

O aplicativo Android é empacotado com Capacitor. A interface web é compilada localmente e carregada do próprio pacote instalado; o build e a execução não dependem de uma plataforma externa de criação ou preview.

> A conexão com Supabase, GitHub e provedores de IA ainda exige internet. Chaves privadas e tokens de integração devem permanecer no servidor ou em cofres seguros, nunca embutidos no APK.

## Tecnologias

- React e TypeScript
- Vite e TanStack Start com plugins oficiais
- Nitro para o runtime de servidor
- Capacitor para Android e iOS; adaptador desktop para Windows
- Supabase para serviços de backend
- GitHub Actions para automação de build

## Desenvolvimento local

Requisitos: Node.js e npm.

```sh
git clone https://github.com/layonelhayes-dot/comando-master.git
cd comando-master
npm install
npm run dev
```

## Gerar o pacote web para Android

A partir da raiz do projeto:

```sh
cd android-wrapper
npm install
npm run android:bundle
```

O fluxo de CI do GitHub Actions também pode compilar o APK de depuração. Consulte a aba **Actions** do repositório para acompanhar a execução e baixar o artefato quando o workflow terminar com sucesso.

## Configuração segura

Configure as variáveis e secrets exigidos pelos workflows e pelo backend diretamente nos ambientes correspondentes (GitHub Actions e Supabase). Não publique arquivos `.env`, chaves de API, tokens pessoais ou credenciais de serviço no repositório.

## Estado do projeto

A branch `android/local-native-app` é uma base histórica do template Android nativo. A consolidação atual está sendo conduzida em branches e PRs isoladas; consulte a auditoria-mestre para o estado, evidências, pendências e sequência de integração. Builds de CI não comprovam instalação física, assinatura de distribuição ou operação em produção.
