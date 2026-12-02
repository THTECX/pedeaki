// Cartões do perfil do motoboy (meta da semana e indicação): npx esbuild scripts/teste-balcao/motoboy-cartoes.tsx --bundle --platform=node --format=cjs --jsx=automatic --alias:@novo=./src --outfile=scripts/teste-balcao/motoboy-cartoes.cjs && node scripts/teste-balcao/motoboy-cartoes.cjs
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MetaDaSemana, CartaoDeIndicacao } from '@novo/components/MotoboyMetaEIndicacao';
(globalThis as any).window = { location: { origin: 'https://pedeaki.tecx.pro' } };
let ok = 0, falha = 0; const conf = (c: boolean, m: string) => { if (c) ok++; else { falha++; console.log('FALHOU', m); } };
const a = renderToStaticMarkup(<MetaDaSemana entregas={30} />);
conf(a.includes('Nível Bronze') && a.includes('Faltam <b>10</b> para o nível Prata') && a.includes('width:50%'), 'meta 30');
conf(renderToStaticMarkup(<MetaDaSemana entregas={0} />).includes('Sem nível ainda'), 'meta 0');
conf(renderToStaticMarkup(<MetaDaSemana entregas={90} />).includes('nível mais alto'), 'meta ouro');
const c = renderToStaticMarkup(<CartaoDeIndicacao codigo="MARCOS47" nome="Marcos Silva" indicados={3} />);
conf(c.includes('MARCOS47') && c.includes('3 cliente(s) novo(s)') && c.includes('<svg') && c.includes('wa.me/?text='), 'cartão de indicação');
conf(c.includes(encodeURIComponent('https://pedeaki.tecx.pro/?ref=MARCOS47')), 'link no WhatsApp');
console.log(`ok ${ok} falha ${falha}`);
