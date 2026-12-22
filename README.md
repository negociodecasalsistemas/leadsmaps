# Busca de Telefones

Busca contatos por termo e região, com relatório, andamento de cada contato e cota do Google controlada sozinha.
GitHub (código) + Vercel (site e servidor) + Firebase (login e banco).

## Instalação

### 1. GitHub
Crie um repositório **privado** e envie o conteúdo desta pasta (em "uploading an existing file", arraste tudo).

### 2. Firebase (plano Spark, gratuito)
1. **Authentication** → Método de login → ative **Google**.
2. **Firestore Database** → criar banco → aba **Regras** → cole o conteúdo de `firestore.rules` e publique.
   Se o projeto já é usado por outro sistema, **não substitua as regras**: elas bloqueariam o outro sistema. Prefira um projeto novo.
3. Configurações do projeto → **Seus apps** → app Web → copie o `firebaseConfig` como JSON (chaves entre aspas).
4. Configurações do projeto → **Contas de serviço** → **Gerar nova chave privada**. Esse arquivo é secreto: nunca vai para o GitHub.

### 3. Google Cloud
1. Ative a **Places API (New)** e crie uma chave nova, restrita a essa API. Se a chave antiga foi compartilhada, apague-a.
2. **Trava de segurança (faça uma única vez):** Google Maps Platform → Quotas → Places API (New) →
   `SearchTextRequest per day` = **32**. Assim o próprio Google recusa o excesso (32 x 31 = 992, abaixo das 1.000 grátis).
3. A franquia vale por **conta de faturamento**. Não use a mesma conta em outro sistema que chame essa mesma busca.

### 4. Vercel
Importe o repositório (Framework: **Other**, sem comando de build). Em **Settings → Environment Variables**:

| Variável | Valor |
|---|---|
| `GOOGLE_PLACES_KEY` | chave do passo 3 |
| `FIREBASE_SERVICE_ACCOUNT` | conteúdo do arquivo da conta de serviço |
| `FIREBASE_WEB_CONFIG` | o `firebaseConfig` em JSON |
| `ALLOWED_EMAILS` | seu e-mail Google |
| `JA_USADAS` | opcional: buscas já feitas neste mês, ex. `2026-12:40` |

Faça o **Redeploy**. Depois, no Firebase → Authentication → Configurações → **Domínios autorizados**, adicione o domínio da Vercel.

## Como a cota funciona
- 950 buscas por mês (folga sobre as 1.000 grátis), divididas pelos dias que faltam, no máximo 31 por dia.
- O que não for usado em um dia passa para os seguintes.
- O contador fica no Firestore e vale para todos os aparelhos.
- O dia e o mês viram no horário do Pacífico, como no Google.

## O que fica salvo
- **Google:** identificador do lugar, seu andamento, sua anotação e o histórico de buscas. Os termos do Google não permitem guardar nome e telefone.
- **OpenStreetMap:** tudo, inclusive nome e telefone. Tem menos telefones que o Google. Sem cota do Google, mas é um serviço compartilhado: use com moderação.

## Avisos
- O plano **Hobby da Vercel é só para uso pessoal não comercial**. Se usar para prospectar clientes, é preciso o plano Pro ou outra hospedagem.
- Os preços e termos podem mudar; confira de vez em quando.
- A região é um retângulo no mapa, então pode trazer lugares da borda de bairros vizinhos.

## Testes
`npm install && npm test`
