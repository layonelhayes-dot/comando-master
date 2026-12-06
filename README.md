# KSI — Kinetic Solutions Interface

**KSI — Kinetic Solutions Interface // Plataforma integrada de desenvolvimento e execução**

KSI é a plataforma principal do ecossistema. Ela reúne o agente de desenvolvimento STINGER e a camada de empacotamento nativo KS-C, integrando projetos, persistência local, backend e serviços externos.

## Arquitetura do ecossistema

- **KSI:** plataforma principal e ambiente de integração/execução.
- **STINGER:** agente de desenvolvimento. Interpreta solicitações, planeja, cria e modifica código, configura integrações e APIs autorizadas, executa testes, diagnostica falhas e corrige projetos. O objetivo é que consiga conduzir o ciclo completo de desenvolvimento de um aplicativo.
- **KS-C:** pipeline de empacotamento multiplataforma baseado em Capacitor. Recebe do STINGER o projeto publicado no GitHub e gera pacotes nativos: APK/AAB para Android, IPA para iOS e instalador Windows por meio de um adaptador desktop como Tauri ou Electron. Não cria a aplicação nem substitui o STINGER.

O fluxo-alvo é: **usuário → STINGER (planejar, desenvolver, testar e publicar no GitHub) → KS-C (fixar o commit, empacotar e validar por plataforma) → aplicativo instalável**. Android e iOS usam Capacitor; Windows exige um adaptador desktop. STINGER pode iterar com testes e correções antes de solicitar o build final.

Consulte [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) para responsabilidades, limites de segurança e critérios de conclusão.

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

A branch `android/local-native-app` concentra o trabalho de empacotamento Android e integração do backend. A publicação e os testes de ponta a ponta dos serviços devem ser concluídos antes de considerar a integração pronta para produção.
