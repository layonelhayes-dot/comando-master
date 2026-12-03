# KSI — Kinetic Solutions Interface

**KSI — Kinetic Solutions Interface // Multi-Agent Orchestrator**

KSI é uma interface de orquestração multiagente para analisar projetos, planejar alterações e coordenar integrações com serviços de IA, GitHub e Supabase.

## Aplicativo Android

O aplicativo Android é empacotado com Capacitor. A interface web é compilada localmente para os arquivos do app e carregada do próprio pacote instalado, sem depender de uma página hospedada na Lovable para renderizar a tela principal.

> A conexão com Supabase, GitHub e provedores de IA ainda exige internet. Chaves privadas e tokens de integração devem permanecer no servidor, nunca dentro do APK.

## Tecnologias

- React e TypeScript
- Vite
- Capacitor para Android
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

A branch `android/local-native-app` concentra o trabalho de empacotamento Android e integração do backend. A publicação e os testes de ponta a ponta dos serviços devem ser concluídos antes de considerar a integração pronta para produção.
