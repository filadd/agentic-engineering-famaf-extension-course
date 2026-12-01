# Demo 4 · Un agente en el pizarrón (`demo-4-canvas-agent/`)

Un pizarrón de tldraw compartido, servido desde tu máquina, con agentes de `pi-durable` adentro. Cualquiera que abra el link dibuja con los demás en vivo, y le pide cosas al agente escribiendo `@agent`, en el chat del cursor o en el texto de cualquier elemento. Un coordinador recibe cada pedido, contesta en su chat y le pasa el trabajo a un worker, que dibuja con su propio cursor ("Agent · café") mientras el coordinador ya atiende el pedido siguiente. Los agentes trabajan como una persona más: mueven su cursor, crean notas, cajas, textos, marcos y flechas, editan y acomodan lo que hay. Solo pueden borrar lo que dibujaron ellos, nunca lo que hizo una persona.

## Correrla

```
cd demo-4-canvas-agent
npm install
echo "ZAI_API_KEY=tu-key" > .env
npm start
```

`npm start` arma la app en un solo archivo (`dist/`) y la sirve: el pizarrón queda en `http://localhost:5174`. `npm run dev` sirve el código fuente con Vite, que recarga con cada cambio pero manda cada módulo por separado; sirve para desarrollar en local, no a través de un túnel, donde cada archivo cuesta un viaje de ida y vuelta.

El modelo es `zai/glm-5.4`; `AGENT_MODEL` en el `.env` elige otro modelo de Z.AI.

## Compartirla con la clase

En otra terminal, una de estas dos:

```
npm run tunnel         # Cloudflare: https://…trycloudflare.com, sin cuenta
npm run tunnel:ngrok   # ngrok: https://…ngrok-free.dev, con la cuenta configurada en ngrok
```

El link que imprimen es el que se comparte, y cambia cada vez que se abre el túnel.

- **Cloudflare** no pide cuenta, pero se conecta por el puerto 7844, que algunas redes bloquean: si `cloudflared` muestra `no route to host` o `failed to dial a quic connection`, usá ngrok. Si tu máquina no resuelve el link recién creado, esperá un minuto: el DNS local guarda el primer "no existe".
- **ngrok** sale por el puerto 443, que casi ninguna red bloquea. El plan gratis muestra una página de aviso la primera vez que alguien abre el link: hay que apretar "Visit Site".

Sin túnel, en la misma red: `http://<tu-ip>:5174`. Muchas redes de facultad aíslan a los dispositivos entre sí, así que conviene probarlo antes de la clase.

tldraw pide licencia para producción, pero no para desarrollo, y decide cuál es cuál con el `NODE_ENV` del bundle. Por eso `npm run build` arma la app con `NODE_ENV=development`: tldraw la trata como desarrollo y solo muestra el aviso "Get a license for production" en una esquina. Un build de producción servido por un túnel HTTPS escondería el editor a los 5 segundos.

## Pedirle cosas al agente

Al entrar, la página pregunta tu nombre; `?user=Ana` en el link lo fija. Hay dos formas de pedir:

- **Chat del cursor**: apretá `/`, escribí `@agent …` y Enter. El agente recibe el mensaje, quién lo mandó, dónde estaba el cursor y qué elementos había debajo ("esto", "acá").
- **En un elemento**: escribí `@agent …` en una nota, una caja o un texto. El pedido sale cuando terminás de editarlo (click afuera o Escape). Queda marcado como atendido en el propio elemento, así que no se repite; si cambiás el texto, vuelve a salir.

Quién recibe cada mensaje:

- `@<nombre>` llega al worker con ese nombre, el que aparece en su cursor ("Agent · retro" → `@retro`).
- Cualquier mensaje del chat del cursor adentro del marco de una actividad continua, y cualquier `@agent` escrito ahí, llega al worker que la lleva.
- Cualquier otro `@agent` llega al coordinador.

Pedidos para probar: *"@agent armá un diagrama de cómo se prepara un café"*, una nota con *"@agent agregá tres ideas más al lado de esta"*, *"@agent ordená estas notas en columnas por tema"*.

Si llegan varios pedidos juntos, cada uno va a su propio worker y se dibujan en paralelo. Un pedido que corrige un trabajo anterior ("hacelo azul") va al worker que lo hizo, que se acuerda de lo que dibujó. Cada pedido al coordinador incluye también lo que cambiaron los demás desde su último turno.

## Actividades continuas

Algunos pedidos no terminan con un dibujo: *"@agent armemos una retro: cada uno escribe notas de lo que le gustó y lo que no, vos agrupalas por tema y poné un resumen debajo de cada grupo"*. El coordinador le pasa la actividad a un worker, que arma un marco para la actividad y lo empieza a mirar (`watch`). Desde ahí, el worker recibe directamente, sin pasar por el coordinador:

- cada nota o forma que alguien termina de escribir adentro del marco, con quién la escribió;
- cada forma que alguien mueve dentro del marco, mete o saca, unos segundos después de soltarla.

Los cambios que llegan mientras el worker trabaja le llegan juntos en su turno siguiente. La actividad termina con *"@retro terminamos"*: el worker deja de mirar (`unwatch`) y puede dejar un resumen final. Lo que mira queda guardado, así que sigue mirando después de reiniciar el servidor.

## Cómo está armado

Un solo proceso de Node (`server/main.ts`) sirve la app de tldraw con Vite y aloja tres piezas:

- **La sala** (`server/canvas/room.ts`): un `TLSocketRoom` de `@tldraw/sync-core` al que se conectan todas las pestañas. Guarda el pizarrón en `data/canvas.json`.
- **Los agentes como participantes** (`server/canvas/peer.ts`, `agentPeers.ts`): cada agente es un cliente de sync igual al de una pestaña, con su propio store y su presencia (cursor, nombre, color, chat). Se conecta a la sala dentro del mismo proceso (`localSocket.ts`), así que lo que hace llega a los demás como el cambio de otro participante.
- **Los agentes** (`server/agent/`): un `Harness` de `pi-durable` sobre `data/agent.sqlite`. Su entorno es el pizarrón: no tienen las tools de código (`read`, `write`, `bash`), y lo único que pueden borrar es lo que dibujaron ellos.
  - El **coordinador** es la conversación principal. Tiene `look`, `screenshot`, `say` y `worker`, pero no dibuja: atiende cada pedido en un turno corto y le pasa el trabajo a un worker.
  - Cada **worker** es otra conversación durable, con `look`, `screenshot`, `create`, `connect`, `update`, `delete`, `say`, `watch` y `unwatch`. `delete` solo borra formas que dibujó un agente (y las flechas pegadas a ellas), para que puedan corregir su propio trabajo. La tool `worker` (`agent/workers/`) sigue el ejemplo de subagentes en segundo plano de `pi-durable`: la conversación del worker pertenece a una tarea ancla en segundo plano, así que el coordinador no la espera, y cada mensaje lo entrega una tarea "reporter" que espera la respuesta y se la manda al coordinador como un mensaje nuevo.

Los disparadores están en `server/triggers/createDispatcher.ts`, que decide quién recibe cada cosa. tldraw sabe qué forma está editando cada pestaña, pero no lo sincroniza, así que cada pestaña le avisa al servidor: `src/editingEndNotify.ts` manda `/api/edited` cuando alguien termina de editar una forma y `src/cursorChatNotify.ts` manda `/api/chat` cuando se cierra el chat del cursor. Los movimientos se detectan en el servidor, mirando la sala.

Cuando una persona escribe, tldraw mide el texto en el navegador y agranda el elemento. Los agentes escriben desde el servidor, donde no hay nada con qué medir, así que cada pestaña ajusta los elementos de los agentes al llegar, con la misma lógica de tldraw (`src/fitAgentShapes.ts`).

## Lo durable

Las conversaciones y las tareas viven en SQLite: si cortás el servidor mientras los workers dibujan y lo volvés a levantar, cada uno sigue desde la última tool que terminó (una tool cortada a la mitad vuelve al modelo como interrumpida), y su informe le llega igual al coordinador. Los pedidos que esperaban en la cola siguen ahí. Para empezar de cero, borrá `data/`.
