# Requisitos Funcionais
Referência: planilha "Orçamento Familiar v2" (um bloco por mês com receitas, despesas, parcelas n/N e status).

1. **Acesso** — cada pessoa da família tem usuário e senha; todos compartilham o mesmo orçamento.
   Não há cadastro pela tela. Troca de senha e "sair dos outros aparelhos" em Ajustes.
   Contas e cartões também ficam em Ajustes: desativar mantém o histórico; excluir deixa os lançamentos sem conta/cartão.
2. **Mês** — navegação ◀ ▶ ou toque no nome do mês para ir direto a qualquer um; resumo com receitas, despesas, saldo do mês, pago × a pagar, linha do mês (uma coluna por dia: vazada = em aberto, cheia = paga; acompanha despesas ou receitas) e saldo acumulado
   (equivale ao "Saldo Anterior" da planilha; em Ajustes dá para recomeçá-lo em um mês, com saldo inicial); lista separada em vencidas, a pagar e
   pagas, com o total de cada grupo e destaque para "vence hoje"; tocar no círculo marca como pago (com desfazer); tocar no item abre a edição.
3. **Lançamentos** — botão + em todas as telas (e atalho ao segurar o ícone do app); receita ou despesa; status Pendente / Agendado / Pago (Recebido); conta/cartão;
   avulso, parcelado (gera N parcelas) ou todo mês (recorrente, com fim opcional). Editar/excluir
   "só este" ou "este e os próximos" em parcelas e fixos.
4. **Fixos** — lista de recorrências (editar valor a partir do mês atual, encerrar) e parcelamentos em
   andamento (n/N pagas, quanto falta).
5. **Relatórios** — receitas × despesas e saldo por mês (6/12/24 meses) ou por ano; tocar ou arrastar no gráfico de saldo
   escolhe um mês, com atalho para abri-lo; despesas por
   conta/cartão; tabela com os mesmos números.
6. **Importação** — histórico da planilha (jan/2021–dez/2026) com conferência mês a mês. Feita e encerrada:
   o importador foi removido em 30/12/2026 (está no histórico do Git).
7. **Notificações** — sino com o número de não lidas; lista guardada por 90 dias com as contas que vencem hoje e
   amanhã, as alterações feitas pela outra pessoa e os meses de uma pessoa (ex.: Mãe) prontos para acertar.
   Tocar marca como lida; cada pessoa tem as próprias marcas.
8. **Avisos no celular** — cada pessoa ativa no próprio aparelho, em Ajustes: contas de hoje e amanhã, às 8h, e
   alterações da outra pessoa, na hora. Sem valores em R$. No iPhone, exige o app na tela inicial (iOS 16.4+).
9. **Acerto mensal com uma pessoa** — o dinheiro dela que entra (ex.: os aluguéis da Mãe) menos as contas dela
   que pagamos. Na tela do mês filtrada pela pessoa: quanto devolver ou cobrar, previsto enquanto algo está em
   aberto. Sobrou: registrar o repasse. Faltou: cobrar dela ou passar a falta para o mês seguinte. O extrato da
   pessoa mostra a situação de cada mês.
