# Impressora Pede Aki (vigia de impressão)

Programa leve que fica perto do relógio no PC da loja e imprime o que o painel (PWA) manda. Windows 7, 8, 10 e 11, sem administrador.

## Na loja
1. No painel: Configurações > Impressora Pede Aki > Baixar.
2. Abrir o arquivo. Se o Windows avisar que não conhece: Mais informações > Executar assim mesmo.
3. Ele se copia para a própria pasta, liga junto com o Windows e fica perto do relógio.
4. No painel, tocar em Conferir. Se o Chrome perguntar sobre acessar o computador, tocar em Permitir.

## Como funciona
- Porta 5055, só neste computador. Aceita apenas páginas do Pede Aki.
- Não sabe o que é um pedido: recebe os bytes prontos. Mudança de cupom, logo ou QR é feita no site.
- Confere se o cupom saiu da fila do Windows; se travar, apaga e avisa o painel.
- Atualiza sozinho quando o site publica versão maior; só aceita arquivo assinado; se a nova não ligar, volta a anterior.
- Dados em %APPDATA%\ImpressoraPedeaki (log.txt, config.ini, impressoras.txt).

## Publicar versão nova
1. Mudar VERSAO em ImpressoraPedeaki.cs (sempre maior).
2. `powershell -ExecutionPolicy Bypass -File impressora\compilar.ps1`
3. `node impressora/teste.cjs win10` e `node impressora/teste.cjs win7`
4. Commit e push de public/agente-impressora.

A chave privada da assinatura fica em %USERPROFILE%\PedeakiChaves (fora do repositório). Sem ela nenhuma loja aceita atualização: guardar uma cópia.
