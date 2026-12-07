# KSI — Kinetic Solutions Interface

**Plataforma integrada de desenvolvimento, execução e empacotamento de aplicações.**

A KSI é a interface principal do ecossistema. Ela integra o agente de engenharia STINGER, o mecanismo de builds KS-C, o histórico de trabalho por repositório e os serviços externos autorizados.

## Componentes

- **KSI:** interface de operação, seleção de repositórios, conversas, persistência local e painel de tarefas.
- **STINGER:** agente de engenharia que interpreta solicitações, analisa repositórios, planeja alterações, edita arquivos, executa validações e publica mudanças em branches e Pull Requests.
- **KS-C:** mecanismo de empacotamento de projetos. O pipeline Android usa Capacitor, fixa o build em um SHA completo do GitHub e produz APK de depuração com arquivo de proveniência.

## Fluxo de engenharia

`KSI → STINGER → branch isolada no GitHub → Pull Request → KS-C → artefato e proveniência`

O STINGER não deve fazer merge automático nem publicar diretamente na branch principal. A execução atual é iniciada pela KSI e ocorre em primeiro plano: mantenha a KSI aberta até a requisição terminar. Fechar o app ou perder a conexão pode interromper a execução; tarefas persistidas podem ser recuperadas pelo painel quando houver checkpoint válido.

Cada repositório deve manter seu próprio contexto e histórico compartilhado entre KSI, STINGER e KS-C. Isso depende de o schema correspondente estar habilitado no backend.

## Estado técnico e limitações conhecidas

- O CI valida testes web, lint direcionado, build web, verificações da Edge Function STINGER e compilação do template Android.
- O pipeline Android genérico foi endurecido para reduzir exposição de credenciais e gerar proveniência SHA-256. O build de template não comprova compatibilidade de qualquer projeto externo.
- O pipeline atual documentado produz APK de depuração Android. Builds release/AAB, assinatura e testes em dispositivos reais ainda exigem configuração e validação próprias.
- iOS requer pipeline macOS/Xcode e credenciais de assinatura Apple.
- Windows requer adaptador desktop, como Tauri ou Electron, e workflow próprio.
- A retomada STINGER é parcial: checkpoints após criação do commit permitem reconciliar branch e Pull Request; etapas anteriores ainda podem precisar ser repetidas.
- Histórico offline preserva divergências locais, mas a sincronização entre dispositivos ainda precisa de compare-and-swap/transação no banco.
- As tabelas de tarefas, memória e chats por repositório precisam ser ativadas pelo fluxo de schema gerenciado pelo Lovable. A existência de migrations na branch não significa que estejam aplicadas no Supabase ativo.
- IDs de modelo foram conferidos nas documentações públicas atuais dos provedores; chamadas reais autenticadas ainda são necessárias para comprovar disponibilidade na conta e compatibilidade operacional.
- O catálogo de plugins não deve ser confundido com um runtime dinâmico de plugins isolados.
- O worker contínuo hospedado foi deliberadamente adiado. Não há promessa de execução autônoma com a KSI fechada.

Consulte:
- [Arquitetura](docs/ARCHITECTURE.md)
- [Execução STINGER e tarefas](docs/STINGER-BACKGROUND-WORKER.md)
- [Builds GitHub do KS-C](docs/KS-C-GITHUB-BUILDS.md)

## Desenvolvimento local

Requisitos: Node.js e npm.

```sh
git clone https://github.com/layonelhayes-dot/comando-master.git
cd comando-master
npm install
npm run dev
```

## Android — template nativo

O workflow de CI compila e verifica o template Android standalone. Para o pipeline de um projeto Capacitor externo, consulte [docs/KS-C-GITHUB-BUILDS.md](docs/KS-C-GITHUB-BUILDS.md).

## Configuração segura

Configure variáveis e secrets diretamente nos ambientes correspondentes, como GitHub Actions e Supabase/Lovable. Não publique arquivos `.env`, chaves de API, tokens pessoais ou credenciais de serviço no repositório. Builds de código externo devem receber somente o ambiente mínimo necessário.

## Regras de contribuição e segurança

- Trabalhe em branches de feature e Pull Requests.
- Não reescreva histórico já publicado em branches conectadas ao Lovable.
- Não altere `main`, não faça merge nem deploy de produção sem autorização explícita.
- Não edite nem aplique migrations manualmente: o `AGENTS.md` determina que alterações de schema sejam solicitadas ao Lovable.
- Não inclua segredos em código, logs, checkpoints, artefatos ou mensagens.
