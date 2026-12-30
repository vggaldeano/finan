# finan

Orçamento da família — receitas, despesas, parcelas e lançamentos fixos, feito para o celular (PWA).

## Rodar localmente
```
npm install
copy .env.example .env      # preencha DATABASE_URL
npm run db:deploy           # aplica as migrações
npm run dev                 # http://localhost:3000
```

## Publicar
O site fica na Hostinger, que atualiza sozinha sempre que algo entra na `main` do GitHub (push ou merge). Para publicar, basta levar a mudança para a `main`.

## Usuários (não há cadastro pela tela)
```
npm run user:create -- <usuario> "<Nome>"   # pede a senha sem mostrar na tela
npm run user:password -- <usuario>
npm run user:list
npm run user:unlock -- <usuario>
```

## Testes
```
npm test
npm run lint
```

Mais detalhes em [docs/](docs/).
