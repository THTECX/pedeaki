# Variações de produto (desenho, 30/11/2026)

Status: proposta revisada com as respostas do Ikarus (30/11). Nada programado ainda.

## O problema

Hoje cada tamanho vira um produto separado: "Pizza Especial (4 fatias)", "(8 fatias)", "(10 fatias)".
Funciona, mas o cardápio fica longo e cada loja mede de um jeito:

- pizza por fatias (4, 8, 10) ou por tamanho (P, M, G);
- açaí por volume (300 ml, 500 ml, 1 L);
- calçado por numeração (34 a 44);
- roupa por tamanho (PP a GG) e por cor.

A meta é o lojista montar isso sozinho, sem mexer no código.

## A ideia em uma frase

Cada produto pode ter grupos de variação. O lojista dá o nome do grupo ("Fatias", "Tamanho", "Numeração", "Cor")
e as opções, cada uma com o seu preço.

Os complementos de hoje continuam como estão: biblioteca de itens com tipo sabor, opcional ou adicional
(decisão de 20/10). A variação é uma coisa nova e separada: ela escolhe a versão do produto. O complemento
continua sendo o que vai junto.

## Regras de um grupo

Cada grupo tem:

- nome livre, com atalhos prontos (Tamanho, Fatias, Volume, Numeração, Cor, Peso);
- opções, cada uma com nome, preço e um botão "acabou" (pausa só aquela opção, por exemplo número 38 esgotado);
- como o preço funciona:
  - "define o preço": o preço da opção é o preço do produto (fatias, tamanho, volume). Só um grupo por produto
    pode ser assim;
  - "soma ao preço": a opção soma ao preço, e o normal é + R$ 0 (cor, tipo de massa);
- sempre obrigatório e com escolha de uma opção só. Escolha de várias já é o papel dos complementos.

Modelos de um toque: "P / M / G", "4 / 8 / 10 fatias", "20 / 30 / 35 cm", "300 / 500 / 700 ml", "34 a 44", "PP a GG".
O lojista toca no modelo e só preenche os preços.

## Como cada pessoa vê

Lojista (painel, tela do produto):
nova seção "Variações (tamanho, fatias, numeração...)". Ele adiciona o grupo, escolhe o modelo ou digita as opções,
e põe os preços. O preço principal do produto vira sozinho o menor preço das opções.

Cliente (cardápio):
- o card mostra "a partir de R$ 30,00";
- ao abrir o produto, aparecem botões grandes com as opções ("4 fatias R$ 30", "8 fatias R$ 50");
- é obrigatório escolher, e o preço muda na hora;
- depois vêm os complementos, como hoje;
- no carrinho aparece "Pizza Especial (8 fatias)".

Pedido, impressão, cozinha e relatórios:
o item já vai gravado com o nome completo, por exemplo "Pizza Especial (8 fatias)", e com o preço da opção.
Assim a impressão, a cozinha, o histórico e a comissão funcionam sem mudança.

Balcão e garçom:
tocar num produto com variação abre uma janelinha com as opções em botões grandes. O código de teclado do produto
continua valendo e abre a mesma janelinha.

## Segurança do preço (a parte delicada)

Hoje o banco confere, em cada pedido do site e do app, que o preço do item não é menor que o do cardápio.
Com variação, ele passa a conferir também:

- se a opção escolhida existe naquele produto e não está pausada;
- se todo grupo obrigatório foi escolhido;
- se o preço bate com a opção (mais o que os outros grupos somam).

Sem isso, alguém poderia mandar "8 fatias" pelo preço de "4 fatias". Produto sem variação continua conferido
exatamente como hoje.

## Como guardar (técnico)

Uma coluna nova em menu_items: `variacoes` (jsonb). Não precisa de tabela nova (segue a decisão de 20/10 de não
criar tabela de grupos). Exemplo:

    [{ "id": "g1", "nome": "Fatias", "preco": "define",
       "opcoes": [{ "id": "o1", "nome": "4 fatias", "preco": 30, "pausada": false },
                  { "id": "o2", "nome": "8 fatias", "preco": 50, "pausada": false }] }]

No pedido, o item leva `variacao: [{ "grupo": "g1", "opcao": "o2" }]` junto do nome completo e do preço. O
criar_pedido_publico lê a coluna e confere. A coluna `price` do produto passa a guardar o menor preço ("a partir de").
Por isso a conferência antiga, que exige preço maior ou igual ao do cardápio, continua valendo.

## Importação com IA

A IA passa a devolver o produto com o grupo já montado ("Pizza Especial" com Fatias: 4, 8, 10). Na revisão, aparece
um produto com as opções embaixo.

Ferramenta "Juntar em um produto": marca "Pizza Especial (4 fatias)", "(8 fatias)" e "(10 fatias)", que foram
importados antes, e o app junta tudo num produto só, com o grupo. Pedidos antigos não mudam.

## Pizza meio a meio (decidido: entra; cobra a metade mais cara)

Costume da cidade. Regra do Ikarus: metade de R$ 50 + metade de R$ 40 = cobra R$ 50 (o preço do sabor mais caro
naquele tamanho).

- O lojista marca a categoria (ex.: "Pizzas") como "aceita dividir sabores".
- Em cada opção do grupo que define o preço, ele diz até quantos sabores cabem: 1 (não divide), 2 ou 3.
  Exemplo: 20 cm = 1, 30 cm = 2, 35 cm = 3. Nada fica fixo no código.
- Cliente: escolhe o tamanho e depois "Inteira" ou "Dividir em 2" (ou 3). Os outros sabores vêm das pizzas da mesma
  categoria que têm o mesmo tamanho. O preço é o do sabor mais caro naquele tamanho.
- O pedido grava o item como "Pizza 30 cm: 1/2 Calabresa + 1/2 Frango", com o preço cheio. A impressão e a cozinha
  leem igual.
- O banco confere: todos os sabores existem, têm aquele tamanho, a quantidade cabe no tamanho e o preço é pelo
  menos o do mais caro.

## Borda e adicional com preço por tamanho (decidido: entra)

Exemplo do cardápio do cliente: borda de catupiry ou cheddar custa R$ 5 na de 20 cm, R$ 8 na de 30 cm e R$ 10 na
de 35 cm. Outro: família sem borda R$ 90, com borda R$ 95.

- O item da biblioteca de complementos (adicional) ganha "preço por tamanho": uma linha para cada nome de opção
  (20 cm, 30 cm, 35 cm; ou P, M, G) com o seu preço. Sem a linha, vale o preço normal do item.
- Na tela do cliente, a borda mostra o preço do tamanho que ele escolheu ("Borda catupiry + R$ 8").
- Na pizza meio a meio, a borda é uma só, pelo preço do tamanho.
- O banco confere o preço da borda pelo tamanho escolhido.
- Na tela do lojista, isso fica claro: "Este adicional custa diferente em cada tamanho" e a tabela embaixo.

## Fidelidade

A fidelidade é por pontos: o cliente ganha pontos ao comprar os produtos listados, e os pontos viram desconto em
qualquer compra. Com variação, o produto dá os pontos dele, qualquer que seja a opção. Se um dia o prêmio for um
produto, o lojista escolhe a opção ao cadastrar. Ponto pendente do Ikarus: rever as regras da fidelidade.

## Fora desta primeira versão (os grupos já ficam prontos para receber)

- estoque por opção (roupa e calçado): fica para depois, junto com a melhoria de estoque dos PDVs;
- foto diferente por opção (cor de roupa).

## Fases

1. Pizzaria pronta: banco (coluna e conferência do preço), variações na tela do produto, preço por tamanho no
   adicional, meio a meio, cardápio do cliente e carrinho.
2. Balcão e garçom (janelinha de opções e de sabores), importação com IA trazendo os grupos, ferramenta "Juntar em
   um produto".
3. Estoque por opção e foto por opção, quando entrar loja de roupa ou calçado.

## Respostas do Ikarus (30/11)

1. Meio a meio: sim, é costume; cobra o sabor mais caro.
2. Prêmio: o lojista escolhe a opção; a fidelidade é por pontos que viram desconto (rever depois).
3. Estoque: depois.
4. Borda: cada tamanho tem o seu preço (20 cm R$ 5, 30 cm R$ 8, 35 cm R$ 10).
