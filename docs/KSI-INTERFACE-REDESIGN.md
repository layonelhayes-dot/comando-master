# KSI — Redesign da interface (11/12/2026)

## Identidade visual
- Base grafite/preto industrial, superfícies metálicas em prata fosca e vermelho como cor de destaque.
- Logo oficial KSI/Stinger no cabeçalho, à esquerda do wordmark.
- Texto "Kinetic Solutions Interface" ao lado do wordmark KSI.
- Elementos decorativos de rede anteriores ficam discretos para priorizar o aspecto industrial.

## Cabeçalho e navegação
- Menu hambúrguer de três linhas no canto superior direito.
- Sino/alertas, conversas/histórico, visibilidade do chat e configurações saem da fileira superior e ficam no menu lateral retrátil.
- Menu lateral lista os módulos aprovados: Plugins, KS-3D, KS-Ts, KS-F, KS-S, KS-V, KS-I, KS-N, KS-DB, KS-BT e KS-T, além do Command Center, histórico, notificações e configurações.
- Ações ainda sem tela própria permanecem como pontos de entrada/estrutura, sem declarar que o módulo está operacional.

## Área de conversa
- Seletor de projeto/repositório centralizado acima das mensagens.
- Mensagens em cartões escuros com contornos metálicos discretos e acentos vermelhos.
- Barra de composição inferior com botão +, campo de texto, microfone e envio.

## Botão +
- "Arquivos" mantém o seletor de arquivos atual.
- "DIABLO" mantém a ativação atual do modo DIABLO/ChatGPT.
- Ícone de máscara DIABLO em prata fosca, com fundo transparente, à esquerda do nome.

## Modos de operação
- Conversar, Analisar, Criar e Planejar continuam em um único menu retrátil "Conversar" (ou o modo atualmente selecionado).
- O seletor saiu da linha superior e foi colocado na barra de escrita.
- Quando o campo de texto recebe foco/teclado, o seletor quebra para uma linha abaixo dos controles de microfone e envio.
- Não existe barra permanente duplicada com os quatro modos.

## Limites desta alteração
- Mudanças isoladas em branch própria, sem merge em main, deploy ou alteração no Supabase.
- Itens de menu sem fluxo/tela já existente são apenas pontos de navegação visual e precisam de implementação funcional posterior.
- APK de debug e testes de compilação ainda precisam ser verificados por CI; nenhum APK de distribuição assinado é produzido por esta alteração.
