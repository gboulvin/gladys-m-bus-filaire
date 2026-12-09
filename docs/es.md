# M-Bus filaire — Contadores M-Bus por cable

Lee contadores M-Bus por cable (electricidad, agua, gas, calor) mediante una pasarela TCP, en local y sin nube.

## Requisitos

- Un maestro M-Bus (convertidor de nivel) cableado a sus contadores.
- Una pasarela serie-Ethernet (o `ser2net` / `socat` en un equipo) que exponga el puerto serie M-Bus como socket TCP. La integración se ejecuta en un contenedor aislado sin acceso serie, así que solo habla TCP.

## Instalación

1. En Gladys, abra **Integraciones** y luego la tienda de integraciones externas.
2. Busque **M-Bus filaire** y pulse **Instalar**.
3. Espere a que arranque el contenedor.

## Configuración

Abra la pestaña **Configuración**:

- **Dirección de la pasarela** y **Puerto de la pasarela**: dónde escucha la pasarela M-Bus TCP.
- **Direcciones de los contadores**: las direcciones primarias (0 a 250) de sus contadores, separadas por comas, se admiten rangos (`1, 2, 5-8`).
- **Intervalo de lectura**: frecuencia de lectura (mínimo un minuto, 15 minutos por defecto: M-Bus es lento, no lea demasiado).
- **Tiempo de espera**: cuánto esperar a un contador.

Use **Probar la pasarela y los contadores** para comprobar el cableado y después abra la pestaña Descubrimiento de la integración para añadir sus contadores.

## Uso

Cada contador se convierte en un dispositivo con el nombre de su tipo, fabricante y número de serie. El número de serie identifica al contador: cambiar su dirección en el bus no crea un dispositivo nuevo. Según lo que informe el contador, obtiene energía (kWh), potencia (W), tensión (V), corriente (A), volumen (m³), caudal (m³/h) y temperaturas. Los valores se guardan en el historial.

## Escenas y paneles

- Disparador **Contador sin conexión**: un contador falló tres lecturas seguidas. Variables: `meter`, `address`.
- Disparador **Contador de nuevo en línea**: un contador sin conexión vuelve a responder.
- Acción **Leer los contadores ahora**: lee un contador o todos; salidas `refreshed` y `failed`.
- Widget **Contadores M-Bus**: valor principal en directo de cada contador, su estado de conexión y un botón para releer.

## Solución de problemas

Compruebe que la dirección y el puerto de la pasarela son accesibles desde Gladys, que los contadores están alimentados en el bus y que sus direcciones primarias son correctas. Los contadores responden despacio: aumente el tiempo de espera si falla la lectura.
