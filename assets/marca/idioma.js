/*
 * Idioma de la plataforma (español / inglés) · Negocios con Claridad
 * -----------------------------------------------------------------
 * Botón «EN / ES» en el portal del cliente y en el CRM de la asesora.
 *
 * 1) Textos de la propia web (menús, botones, ayudas, avisos, análisis de números
 *    e impuestos): diccionario fijo revisado a mano. No sale nada del navegador.
 *    El CRM añade su parte con Idioma.agregar() (assets/crm/idioma-crm.js).
 *    Los párrafos con negritas o enlaces llevan su versión inglesa en data-en.
 * 2) Contenido que cambia (noticias del BOE y la AEAT, estrategias, subvenciones,
 *    notas de la asesora): los elementos marcados con data-auto se traducen con la
 *    IA gratuita de Cloudflare (/api/traducir), con el aviso «Traducción
 *    automática». Cada texto se traduce una sola vez: queda guardado en la base de
 *    datos y en este navegador, así que no gasta cupo al volver a verlo.
 *
 * La preferencia se guarda en este navegador. También vale ?lang=en en la URL.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.Idioma = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  // ---------------------------------------------------------------------------
  // Diccionario: texto exacto en español → inglés
  // ---------------------------------------------------------------------------
  const D = {
    // --- Acceso ---
    'Mi portal · Negocios con Claridad': 'My portal · Negocios con Claridad',
    'Portal del cliente': 'Client portal',
    'Tu asesoría fiscal y financiera, a mano.': 'Your tax and financial advisor, at hand.',
    'Email': 'Email',
    'Contraseña': 'Password',
    'Entrar': 'Sign in',
    'He olvidado mi contraseña': 'I forgot my password',
    'Escribe tu email y, si tienes acceso al portal, te enviaremos un enlace para crear una contraseña nueva.': 'Enter your email and, if you have access to the portal, we will send you a link to create a new password.',
    'Enviar enlace': 'Send link',
    'Volver': 'Back',
    'Bienvenida, bienvenido.': 'Welcome.',
    'Te damos la bienvenida.': 'Welcome.',
    'Elige la contraseña con la que entrarás a partir de ahora.': 'Choose the password you will use from now on.',
    'Contraseña nueva': 'New password',
    'Mínimo 10 caracteres. Mejor una frase que solo tú recuerdes.': 'At least 10 characters. A phrase only you remember is best.',
    'Repítela': 'Repeat it',
    'Guardar y entrar': 'Save and sign in',
    'Introduce el código de 6 cifras de tu app de autenticación.': 'Enter the 6-digit code from your authenticator app.',
    'Código': 'Code',
    'Verificar': 'Verify',
    'Tus datos se guardan cifrados en servidores de la Unión Europea y solo los ve tu asesora. Cada acceso queda registrado.': 'Your data is stored encrypted on servers in the European Union and only your advisor can see it. Every access is logged.',
    'Email o contraseña incorrectos.': 'Wrong email or password.',
    'El código no es correcto o ha caducado. Prueba con el siguiente.': 'The code is wrong or has expired. Try the next one.',
    'Tu acceso está pausado. Habla con tu asesora.': 'Your access is paused. Please talk to your advisor.',
    'La contraseña nueva debe ser distinta de la anterior.': 'The new password must be different from the previous one.',
    'La contraseña es demasiado débil: usa al menos 10 caracteres mezclando palabras y números.': 'The password is too weak: use at least 10 characters mixing words and numbers.',
    'Demasiados intentos seguidos. Espera unos minutos.': 'Too many attempts in a row. Please wait a few minutes.',
    'El portal todavía no está conectado.': 'The portal is not connected yet.',
    'El enlace ha caducado o ya se usó. Pide uno nuevo a tu asesora o pulsa «He olvidado mi contraseña».': 'The link has expired or was already used. Ask your advisor for a new one or click “I forgot my password”.',
    'Elige tu contraseña nueva.': 'Choose your new password.',
    'La contraseña debe tener al menos 10 caracteres.': 'The password must have at least 10 characters.',
    'Las dos contraseñas no coinciden.': 'The two passwords do not match.',
    'La contraseña no debe contener tu email.': 'The password must not contain your email.',
    'Si ese email tiene acceso, recibirás un enlace en unos minutos. Si no llega, revisa el spam o pide uno nuevo a tu asesora.': 'If that email has access, you will receive a link in a few minutes. If it does not arrive, check your spam folder or ask your advisor for a new one.',
    'Contraseña guardada. A partir de ahora entra con tu email y esta contraseña.': 'Password saved. From now on, sign in with your email and this password.',
    'Este es el portal de clientes. Tu acceso de asesora está en /crm/.': 'This is the client portal. Your advisor access is at /crm/.',
    'Tu usuario no está vinculado a ningún cliente. Habla con tu asesora.': 'Your user is not linked to any client. Please talk to your advisor.',

    // --- Menú y cabeceras ---
    'Inicio': 'Home',
    'Mis números': 'My figures',
    'Mis impuestos': 'My taxes',
    'Documentos': 'Documents',
    'Asistente': 'Assistant',
    'Mi cuenta': 'My account',
    'Salir': 'Sign out',
    'Próximos impuestos': 'Upcoming taxes',
    'Lo último de tu asesora': 'Latest from your advisor',
    'Ventas': 'Sales',
    'Resultado': 'Result',
    'Margen neto': 'Net margin',
    'Tesorería al cierre': 'Cash at year end',
    'Tus números': 'Your figures',
    'Aún no hay ningún periodo revisado. Cuando tu asesora apruebe tus cuentas, aparecerán aquí.': 'There is no reviewed period yet. When your advisor approves your accounts, they will appear here.',
    'Certificado digital': 'Digital certificate',
    'hoy': 'today',
    'caducado': 'expired',
    'No tienes impuestos pendientes en los próximos 60 días.': 'You have no taxes due in the next 60 days.',
    'Estrategia fiscal': 'Tax strategy',
    'Números': 'Figures',
    'Noticia': 'News',
    'Ver': 'View',
    'Todavía no hay nada nuevo. Te avisaremos por aquí.': 'Nothing new yet. We will let you know here.',

    // --- Mis números ---
    'Periodo': 'Period',
    'Ejercicio': 'Financial year',
    'Tus ingresos y gastos mes a mes': 'Your income and expenses month by month',
    'Sale de tu libro mayor. Las cifras son sin IVA. Pasa el ratón (o el dedo) por una columna para ver el importe exacto.': 'Taken from your general ledger. Figures exclude VAT. Hover (or tap) a column to see the exact amount.',
    'Aún no hay ningún periodo revisado. Cuando tu asesora apruebe tus cuentas, verás aquí tus márgenes, tu liquidez y cómo evoluciona tu negocio.': 'There is no reviewed period yet. When your advisor approves your accounts, you will see your margins, your liquidity and how your business is doing here.',
    'va bien': 'on track',
    'a vigilar': 'watch',
    'a mejorar': 'to improve',
    'bien': 'good',
    'sin referencia': 'no benchmark',
    'Estas recomendaciones son orientativas y se calculan solas con tus números. Antes de tomar una decisión importante, coméntala con tu asesora.': 'These recommendations are for guidance only and are calculated automatically from your figures. Before making an important decision, discuss it with your advisor.',
    'Lo que va bien': 'What is going well',
    'Lo que conviene mejorar': 'What should improve',
    'Cómo mejorarlo:': 'How to improve it:',
    'Cómo se calcula': 'How it is calculated',
    'Fuente:': 'Source:',
    'Referencia:': 'Benchmark:',
    'Ningún indicador de este bloque está en verde todavía.': 'No indicator in this section is green yet.',
    'Ningún indicador de este bloque está fuera de su rango recomendable.': 'No indicator in this section is outside its recommended range.',
    'Nada en verde en este bloque.': 'Nothing green in this section.',
    'Todo lo que tiene rango está dentro de lo recomendable.': 'Everything with a benchmark is within the recommended range.',
    'Resumen del balance': 'Balance sheet summary',
    'Resumen de la cuenta de pérdidas y ganancias': 'Profit and loss summary',
    'Posible causa de disolución': 'Possible ground for dissolution',
    'Patrimonio neto negativo': 'Negative equity',
    'Las deudas superan a todos los bienes y derechos del negocio.': 'Debts exceed all of the business’s assets.',
    'Bancos en descubierto': 'Overdrawn bank accounts',
    'Alguna cuenta bancaria tiene saldo acreedor (descubierto).': 'A bank account has a negative (overdrawn) balance.',

    // Grupos de indicadores
    'Márgenes y resultados': 'Margins and results',
    'Rentabilidad': 'Profitability',
    'Liquidez': 'Liquidity',
    'Endeudamiento y solvencia': 'Debt and solvency',
    'Ciclo de explotación': 'Operating cycle',
    'Autofinanciación y flujos de caja': 'Self-financing and cash flows',
    'Crecimiento': 'Growth',
    'Riesgo de insolvencia': 'Insolvency risk',

    // Indicadores: nombre, qué es, cómo se calcula y referencia
    'Margen bruto': 'Gross margin',
    '(Cifra de negocios − Aprovisionamientos) ÷ Cifra de negocios': '(Revenue − Purchases and materials) ÷ Revenue',
    'De cada 100 € que vendes, lo que queda después de pagar la mercancía y materiales.': 'Out of every €100 you sell, what is left after paying for goods and materials.',
    'EBITDA': 'EBITDA',
    'Resultado de explotación + Amortizaciones + Deterioros y resultados del inmovilizado + Otros gastos que no son pagos − Ingresos que no son cobros (trabajos para el inmovilizado, subvenciones traspasadas, excesos de provisiones)': 'Operating result + Depreciation + Impairment and gains/losses on fixed assets + Other non-cash expenses − Non-cash income (own work capitalised, grants transferred, excess provisions)',
    'Lo que genera la actividad antes de amortizaciones, intereses e impuestos, sin contar apuntes que no mueven dinero.': 'What the business generates before depreciation, interest and taxes, excluding entries that do not move cash.',
    'Rojo si es negativo': 'Red if negative',
    'Margen EBITDA': 'EBITDA margin',
    'EBITDA ÷ Cifra de negocios': 'EBITDA ÷ Revenue',
    'Qué parte de las ventas se convierte en resultado de la actividad antes de amortizar e intereses.': 'How much of sales becomes operating result before depreciation and interest.',
    'Rojo < 0 %, ámbar < 10 % (orientativo del despacho)': 'Red < 0%, amber < 10% (firm’s guideline)',
    'Margen de explotación (BAII ÷ ventas)': 'Operating margin (EBIT ÷ sales)',
    'Resultado de explotación ÷ Cifra de negocios': 'Operating result ÷ Revenue',
    'Beneficio de la actividad por cada euro vendido, sin contar cómo se financia el negocio.': 'Operating profit per euro sold, regardless of how the business is financed.',
    'Rojo < 0 %, ámbar < 5 % (orientativo del despacho)': 'Red < 0%, amber < 5% (firm’s guideline)',
    'Resultado del ejercicio ÷ Cifra de negocios': 'Net result ÷ Revenue',
    'Beneficio final, después de intereses e impuestos, por cada euro vendido.': 'Final profit, after interest and taxes, per euro sold.',
    'Rojo < 0 %, ámbar < 3 % (en el libro, las empresas de éxito del sector informático superan el 3 %)': 'Red < 0%, amber < 3% (in the textbook, successful IT companies exceed 3%)',
    'Peso de los gastos de personal': 'Staff costs as a share of sales',
    'Gastos de personal ÷ Cifra de negocios': 'Staff costs ÷ Revenue',
    'Cuánto de cada euro vendido se destina a sueldos y Seguridad Social.': 'How much of each euro sold goes to salaries and Social Security.',
    'Gastos financieros sobre ventas': 'Finance costs as a share of sales',
    'Gastos financieros ÷ Cifra de negocios': 'Finance costs ÷ Revenue',
    'Cuánto de cada euro vendido se va en intereses.': 'How much of each euro sold goes on interest.',
    'Verde < 3 % (ideal del libro), ámbar ≤ 5 %': 'Green < 3% (textbook ideal), amber ≤ 5%',
    'Punto de equilibrio (umbral de rentabilidad)': 'Break-even point',
    'Costes fijos ÷ (1 − Costes variables ÷ Ventas). Estimación: variables = aprovisionamientos; fijos = personal + otros gastos de explotación + amortizaciones': 'Fixed costs ÷ (1 − Variable costs ÷ Sales). Estimate: variable = purchases and materials; fixed = staff + other operating expenses + depreciation',
    'Las ventas del periodo necesarias para no ganar ni perder. Es una estimación: si el cliente tiene otros costes variables (comisiones, transportes…), el punto real es más alto.': 'The sales needed in the period to neither make nor lose money. It is an estimate: if there are other variable costs (commissions, transport…), the real point is higher.',
    'Rojo si las ventas no llegan al punto de equilibrio': 'Red if sales do not reach break-even',
    'Margen de seguridad': 'Safety margin',
    '(Ventas − Punto de equilibrio) ÷ Ventas': '(Sales − Break-even point) ÷ Sales',
    'Cuánto podrían caer las ventas antes de entrar en pérdidas.': 'How far sales could fall before making a loss.',
    'Rentabilidad económica (ROA)': 'Return on assets (ROA)',
    'Resultado de explotación (BAII) ÷ Activo total': 'Operating result (EBIT) ÷ Total assets',
    'Lo que rinden todos los bienes y derechos del negocio, se financien como se financien.': 'What all of the business’s assets earn, however they are financed.',
    'Rojo < 0 %, ámbar < 5 % (orientativo del despacho; compárala con su sector)': 'Red < 0%, amber < 5% (firm’s guideline; compare with your sector)',
    'Rentabilidad financiera (ROE)': 'Return on equity (ROE)',
    'Resultado del ejercicio ÷ Patrimonio neto (solo si el patrimonio neto es positivo)': 'Net result ÷ Equity (only if equity is positive)',
    'Resultado del ejercicio ÷ Patrimonio neto': 'Net result ÷ Equity',
    'Lo que rinde el dinero que han puesto los propietarios.': 'What the money put in by the owners earns.',
    'Rotación del activo': 'Asset turnover',
    'Cifra de negocios ÷ Activo total': 'Revenue ÷ Total assets',
    'Cuántos euros se venden al año por cada euro invertido en el negocio. ROA = margen × rotación.': 'How many euros are sold per year for each euro invested in the business. ROA = margin × turnover.',
    'Apalancamiento financiero': 'Financial leverage',
    '(Activo ÷ Patrimonio neto) × (Resultado antes de impuestos ÷ Resultado de explotación)': '(Assets ÷ Equity) × (Profit before tax ÷ Operating result)',
    'Si es mayor que 1, endeudarse está mejorando la rentabilidad de los propietarios; si es menor, la está empeorando.': 'If it is above 1, borrowing is improving the owners’ return; if it is below, it is making it worse.',
    'Verde > 1, rojo < 1': 'Green > 1, red < 1',
    'Efecto fiscal': 'Tax effect',
    'Resultado del ejercicio ÷ Resultado antes de impuestos': 'Net result ÷ Profit before tax',
    'Qué parte del beneficio queda después del impuesto (1 − tipo efectivo).': 'How much of the profit is left after tax (1 − effective rate).',
    'Coste medio de la deuda financiera': 'Average cost of financial debt',
    'Gastos financieros ÷ Deuda financiera (saldo medio entre los dos balances)': 'Finance costs ÷ Financial debt (average balance between the two balance sheets)',
    'Gastos financieros ÷ Deuda financiera': 'Finance costs ÷ Financial debt',
    'El tipo de interés medio que se está pagando a bancos y financieras.': 'The average interest rate being paid to banks and lenders.',
    'Rentabilidad económica − coste de la deuda': 'Return on assets − cost of debt',
    'ROA − Coste medio de la deuda': 'ROA − Average cost of debt',
    'Si es positivo, cada euro prestado rinde más de lo que cuesta.': 'If positive, each borrowed euro earns more than it costs.',
    'Liquidez general': 'Current ratio',
    'Activo corriente ÷ Pasivo corriente': 'Current assets ÷ Current liabilities',
    'Por cada euro que hay que pagar en menos de un año, cuántos euros hay para cobrar o vender en ese plazo. Muy por encima de 2 puede indicar dinero ocioso.': 'For every euro due within a year, how many euros there are to collect or sell in that time. Well above 2 may point to idle money.',
    'Rojo < 1, ámbar < 1,5 (ideal del libro: 1,5 a 2)': 'Red < 1, amber < 1.5 (textbook ideal: 1.5 to 2)',
    'Test ácido (tesorería)': 'Acid test (quick ratio)',
    '(Activo corriente − Existencias − Activos no corrientes mantenidos para la venta) ÷ Pasivo corriente': '(Current assets − Inventory − Non-current assets held for sale) ÷ Current liabilities',
    'Lo mismo que la liquidez, pero sin contar el almacén ni lo que está a la venta, que tardan más en convertirse en dinero.': 'The same as the current ratio, but without stock or assets for sale, which take longer to turn into cash.',
    'Rojo < 0,7, ámbar < 1 (ideal del libro: 1)': 'Red < 0.7, amber < 1 (textbook ideal: 1)',
    'Disponibilidad inmediata': 'Cash ratio',
    '(Tesorería + Inversiones financieras a corto) ÷ Pasivo corriente': '(Cash + Short-term investments) ÷ Current liabilities',
    'Qué parte de las deudas a corto se podría pagar hoy con el dinero del banco y depósitos.': 'How much of short-term debt could be paid today with money in the bank and deposits.',
    'Rojo < 0,1, ámbar < 0,3 (ideal del libro: 0,3)': 'Red < 0.1, amber < 0.3 (textbook ideal: 0.3)',
    'Fondo de maniobra': 'Working capital',
    'Activo corriente − Pasivo corriente': 'Current assets − Current liabilities',
    'El colchón que queda tras atender las deudas a corto con lo que se cobra a corto. Si es negativo, hay tensión de caja.': 'The cushion left after paying short-term debts with what is collected in the short term. If negative, cash is tight.',
    'Fondo de maniobra sobre pasivo corriente': 'Working capital to current liabilities',
    'Fondo de maniobra ÷ Pasivo corriente': 'Working capital ÷ Current liabilities',
    'El tamaño del colchón en relación con las deudas a corto.': 'The size of the cushion relative to short-term debts.',
    'Rojo < 0, ámbar < 0,5 (ideal del libro: 0,5 a 1)': 'Red < 0, amber < 0.5 (textbook ideal: 0.5 to 1)',
    'Necesidades operativas de fondos (fondo de maniobra necesario)': 'Operating working capital needs',
    '(Activo corriente − Inversiones financieras a corto) − (Pasivo corriente − Deudas con bancos a corto)': '(Current assets − Short-term investments) − (Current liabilities − Short-term bank debt)',
    'El dinero que la actividad necesita tener inmovilizado en almacén y clientes, descontado lo que financian proveedores, Hacienda y Seguridad Social.': 'The money the business needs tied up in stock and customers, minus what suppliers, the Tax Agency and Social Security finance.',
    'Fondo de maniobra − necesidades operativas': 'Working capital − operating needs',
    'Fondo de maniobra − NOF': 'Working capital − operating needs',
    'Si es negativo (déficit), la actividad se está sosteniendo con crédito bancario a corto; si es positivo, con recursos estables.': 'If negative (shortfall), the business is relying on short-term bank credit; if positive, on stable funds.',
    'Rojo si hay déficit': 'Red if there is a shortfall',
    'Endeudamiento': 'Debt ratio',
    'Pasivo exigible ÷ (Patrimonio neto + Pasivo exigible)': 'Total liabilities ÷ (Equity + Total liabilities)',
    'Qué parte del negocio se financia con deudas y no con dinero propio. Por debajo de 40 % el libro habla de exceso de capitales propios.': 'How much of the business is financed with debt rather than own funds. Below 40% the textbook speaks of excess equity.',
    'Verde ≤ 60 %, ámbar ≤ 70 % (ideal del libro: 40-60 %)': 'Green ≤ 60%, amber ≤ 70% (textbook ideal: 40–60%)',
    'Autonomía financiera': 'Financial autonomy',
    'Patrimonio neto ÷ Pasivo exigible': 'Equity ÷ Total liabilities',
    'Cuántos euros propios hay por cada euro de deuda.': 'How many euros of own funds there are per euro of debt.',
    'Rojo < 0,43, ámbar < 0,67 (equivalen a endeudamiento del 70 % y 60 %; ideal del libro 0,7-1,5)': 'Red < 0.43, amber < 0.67 (equivalent to 70% and 60% debt ratios; textbook ideal 0.7–1.5)',
    'Garantía (solvencia)': 'Solvency (assets to liabilities)',
    'Activo total ÷ Pasivo exigible': 'Total assets ÷ Total liabilities',
    'Cuántas veces cubren los bienes del negocio todas sus deudas. Por debajo de 1 hay más deudas que bienes.': 'How many times the business’s assets cover all its debts. Below 1 there are more debts than assets.',
    'Rojo < 1 (libro), ámbar < 1,5 (orientativo del despacho)': 'Red < 1 (textbook), amber < 1.5 (firm’s guideline)',
    'Calidad de la deuda': 'Debt quality',
    'Pasivo corriente ÷ Pasivo exigible': 'Current liabilities ÷ Total liabilities',
    'Qué parte de la deuda vence en menos de un año. Cuanto menor, más cómoda es la deuda.': 'How much of the debt falls due within a year. The lower, the more comfortable the debt.',
    'Verde ≤ 60 % (referencia del libro para empresas de éxito del sector informático), ámbar ≤ 80 % (orientativo del despacho)': 'Green ≤ 60% (textbook benchmark for successful IT companies), amber ≤ 80% (firm’s guideline)',
    'Cobertura del inmovilizado': 'Fixed asset coverage',
    '(Patrimonio neto + Pasivo no corriente) ÷ Activo no corriente': '(Equity + Non-current liabilities) ÷ Non-current assets',
    'Si es mayor que 1, el inmovilizado está financiado con recursos estables y sobra para el circulante.': 'If above 1, fixed assets are financed with stable funds and there is some left for working capital.',
    'Rojo < 1': 'Red < 1',
    'Cobertura de gastos financieros': 'Interest coverage',
    'Resultado de explotación (BAII) ÷ Gastos financieros': 'Operating result (EBIT) ÷ Finance costs',
    'Cuántas veces cubre el resultado de la actividad los intereses.': 'How many times the operating result covers interest.',
    'Rojo < 1,5, ámbar < 3 (orientativo del despacho; el libro: «elevado»)': 'Red < 1.5, amber < 3 (firm’s guideline; the textbook: “high”)',
    'Deuda financiera neta ÷ EBITDA': 'Net financial debt ÷ EBITDA',
    '(Deudas con bancos y financieras − Tesorería − Inversiones financieras a corto) ÷ EBITDA anual': '(Bank and lender debt − Cash − Short-term investments) ÷ Annual EBITDA',
    'Cuántos años de resultado bruto harían falta para devolver la deuda bancaria neta.': 'How many years of gross result it would take to repay net bank debt.',
    'Verde ≤ 3, ámbar ≤ 4,5 (orientativo del despacho); rojo si hay deuda y el EBITDA no es positivo': 'Green ≤ 3, amber ≤ 4.5 (firm’s guideline); red if there is debt and EBITDA is not positive',
    'Periodo medio de almacenamiento': 'Average inventory period',
    'Días que pasa de media la mercancía en el almacén hasta que se consume o vende.': 'Average days goods stay in stock until they are used or sold.',
    'Existencias (saldo medio entre los dos balances) ÷ Aprovisionamientos × días': 'Inventory (average balance between the two balance sheets) ÷ Purchases × days',
    'Rotación de existencias': 'Inventory turnover',
    'Cuántas veces al año se renueva el almacén.': 'How many times a year stock is renewed.',
    'Aprovisionamientos ÷ Existencias (anual)': 'Purchases ÷ Inventory (annual)',
    'Periodo medio de cobro': 'Average collection period',
    'Días que tardan de media los clientes en pagar. Las ventas se multiplican por el IVA porque el saldo de clientes lo incluye.': 'Average days customers take to pay. Sales are multiplied by VAT because the customer balance includes it.',
    'Verde ≤ 60 días (plazo legal), ámbar ≤ 90': 'Green ≤ 60 days (legal limit), amber ≤ 90',
    'Periodo medio de pago': 'Average payment period',
    'Días que se tarda de media en pagar a proveedores. El libro usa solo las compras; aquí se suman los servicios porque el saldo incluye a los acreedores (cuenta 41). No es el cálculo oficial de la memoria (Resolución ICAC de 29-1-2016).': 'Average days taken to pay suppliers. The textbook uses only purchases; services are added here because the balance includes other creditors (account 41). This is not the official calculation for the notes to the accounts (ICAC Resolution of 29-1-2016).',
    'Ciclo de maduración': 'Operating cycle (days)',
    'Periodo de almacenamiento + Periodo de cobro': 'Inventory period + Collection period',
    'Días que pasan desde que entra la mercancía hasta que se cobra la venta.': 'Days from when goods come in until the sale is collected.',
    'Ciclo de caja': 'Cash conversion cycle',
    'Almacenamiento + Cobro − Pago': 'Inventory + Collection − Payment',
    'Días que el negocio tiene que financiar por su cuenta entre que paga a proveedores y cobra a clientes. Si es negativo, los proveedores financian la actividad.': 'Days the business must finance itself between paying suppliers and collecting from customers. If negative, suppliers are financing the business.',
    'Cash flow (autofinanciación generada)': 'Cash flow (self-generated funds)',
    'Resultado del ejercicio + Amortizaciones': 'Net result + Depreciation',
    'Recursos que genera el negocio en el periodo para devolver deudas, invertir o repartir.': 'Funds the business generates in the period to repay debt, invest or distribute.',
    'Cash flow sobre ventas': 'Cash flow to sales',
    'Cash flow ÷ Cifra de negocios': 'Cash flow ÷ Revenue',
    'Recursos generados por cada euro vendido.': 'Funds generated per euro sold.',
    'Rojo < 0 %, ámbar < 5 % (en el libro, las empresas de éxito del sector informático superan el 5 %)': 'Red < 0%, amber < 5% (in the textbook, successful IT companies exceed 5%)',
    'Cash flow sobre activo': 'Cash flow to assets',
    'Cash flow ÷ Activo total': 'Cash flow ÷ Total assets',
    'Recursos generados por cada euro invertido.': 'Funds generated per euro invested.',
    'Flujo de caja libre (estimado)': 'Free cash flow (estimated)',
    'BAII × (1 − tipo efectivo) + Amortizaciones − Inversión en inmovilizado − Aumento de NOF. Inversión en inmovilizado = variación del activo no corriente neto + amortizaciones': 'EBIT × (1 − effective tax rate) + Depreciation − Investment in fixed assets − Increase in operating working capital. Investment in fixed assets = change in net non-current assets + depreciation',
    'El dinero que deja la actividad después de invertir en inmovilizado y en circulante; con él se pagan deudas e intereses y se reparten dividendos.': 'The cash the business leaves after investing in fixed assets and working capital; it pays debts and interest and funds dividends.',
    'Evolución de las ventas': 'Sales growth',
    '(Ventas del periodo − Ventas del periodo anterior) ÷ Ventas del periodo anterior': '(Sales this period − Sales last period) ÷ Sales last period',
    'Cuánto han subido o bajado las ventas.': 'How much sales have gone up or down.',
    'Rojo si bajan': 'Red if they fall',
    'Evolución del EBITDA': 'EBITDA growth',
    '(EBITDA actual − EBITDA anterior) ÷ EBITDA anterior': '(Current EBITDA − Previous EBITDA) ÷ Previous EBITDA',
    'Cuánto ha mejorado o empeorado el resultado de la actividad. Solo si el EBITDA anterior era positivo.': 'How much the operating result has improved or worsened. Only if the previous EBITDA was positive.',
    'Evolución del activo': 'Asset growth',
    '(Activo actual − Activo anterior) ÷ Activo anterior': '(Current assets total − Previous assets total) ÷ Previous assets total',
    'Cuánto ha crecido el tamaño del negocio.': 'How much the size of the business has grown.',
    'Apalancamiento operativo': 'Operating leverage',
    'Variación del resultado de explotación ÷ Variación de las ventas': 'Change in operating result ÷ Change in sales',
    'Qué parte del aumento (o caída) de ventas ha llegado al resultado. Alto = los costes fijos se están diluyendo.': 'How much of the rise (or fall) in sales has reached the result. High = fixed costs are being spread.',
    'Indicador Z para empresas españolas': 'Z-score for Spanish companies',
    '−3,9 + 1,28 × Activo corriente ÷ Pasivo corriente + 6,1 × Patrimonio neto ÷ (PN + Pasivo) + 6,5 × Beneficio neto ÷ Activo + 4,8 × Beneficio neto ÷ Patrimonio neto': '−3.9 + 1.28 × Current assets ÷ Current liabilities + 6.1 × Equity ÷ (Equity + Liabilities) + 6.5 × Net profit ÷ Assets + 4.8 × Net profit ÷ Equity',
    'Indicador estadístico de riesgo: negativo anticipa posibles problemas graves si no se toman medidas. Es orientativo, no un diagnóstico.': 'Statistical risk indicator: a negative value anticipates possible serious problems if no action is taken. It is a guide, not a diagnosis.',
    'Umbral orientativo del despacho (no es una norma)': 'Firm’s guideline threshold (not a regulation)',

    // Diagnóstico: rangos recomendados
    'No hay un rango general: depende del sector. Compáralo con tus periodos anteriores.': 'There is no general benchmark: it depends on the sector. Compare it with your previous periods.',
    'Positivo.': 'Positive.',
    'A partir del 10 %.': 'From 10% upwards.',
    'A partir del 5 %.': 'From 5% upwards.',
    'A partir del 3 %.': 'From 3% upwards.',
    'Por debajo del 3 % (hasta el 5 % es vigilable).': 'Below 3% (up to 5% is worth watching).',
    'Que tus ventas lo superen.': 'Your sales should exceed it.',
    'A partir del 5 % (compárala con tu sector).': 'From 5% upwards (compare with your sector).',
    'Mayor que 1.': 'Above 1.',
    'Entre 1,5 y 2 (por debajo de 1 hay riesgo de no llegar a los pagos).': 'Between 1.5 and 2 (below 1 there is a risk of not meeting payments).',
    'Alrededor de 1 (por debajo de 0,7, riesgo).': 'Around 1 (below 0.7, risk).',
    'Alrededor de 0,3 (por debajo de 0,1, riesgo).': 'Around 0.3 (below 0.1, risk).',
    'Entre 0,5 y 1.': 'Between 0.5 and 1.',
    'Entre el 40 % y el 60 % (por encima del 70 %, riesgo).': 'Between 40% and 60% (above 70%, risk).',
    'A partir de 0,67 (el ideal del libro está entre 0,7 y 1,5).': 'From 0.67 upwards (the textbook ideal is between 0.7 and 1.5).',
    'A partir de 1,5 (nunca por debajo de 1).': 'From 1.5 upwards (never below 1).',
    'Hasta el 60 % de la deuda a corto plazo.': 'Up to 60% of debt short-term.',
    '1 o más.': '1 or more.',
    'A partir de 3 (por debajo de 1,5, riesgo).': 'From 3 upwards (below 1.5, risk).',
    'Hasta 3 años (más de 4,5, riesgo).': 'Up to 3 years (over 4.5, risk).',
    'Hasta 60 días (plazo máximo legal entre empresas).': 'Up to 60 days (legal maximum between businesses).',
    'Que crezcan respecto al periodo anterior.': 'They should grow compared with the previous period.',
    'Tu punto de equilibrio': 'Your break-even point',
    'El tuyo': 'Yours',

    // Diagnóstico: cuando va bien
    'La actividad genera recursos antes de amortizaciones, intereses e impuestos: el negocio se sostiene por sí mismo.': 'The business generates funds before depreciation, interest and taxes: it pays its own way.',
    'Buen margen de la actividad: tienes recursos para invertir, devolver deuda o soportar una bajada de ventas.': 'Good operating margin: you have funds to invest, repay debt or withstand a drop in sales.',
    'La actividad deja beneficio después de amortizar: el modelo de negocio funciona.': 'The business makes a profit after depreciation: the business model works.',
    'Te queda beneficio final después de intereses e impuestos: puedes reinvertir o retribuir al propietario.': 'You keep a final profit after interest and taxes: you can reinvest or pay the owner.',
    'Los intereses pesan poco en tus ventas: la deuda no está ahogando el negocio.': 'Interest weighs little on your sales: debt is not choking the business.',
    'Vendes por encima de lo necesario para cubrir todos los costes: cada euro extra de venta deja beneficio.': 'You sell above what is needed to cover all costs: every extra euro of sales brings profit.',
    'Tus ventas podrían caer bastante sin entrar en pérdidas: tienes colchón ante un mal trimestre.': 'Your sales could fall quite a lot before making a loss: you have a cushion for a bad quarter.',
    'Lo invertido en el negocio rinde bien: es una buena base para decidir nuevas inversiones.': 'What is invested in the business earns well: a good basis for deciding on new investments.',
    'El dinero de los propietarios rinde más que muchas inversiones sin riesgo.': 'The owners’ money earns more than many risk-free investments.',
    'La deuda está aumentando la rentabilidad de los propietarios.': 'Debt is increasing the owners’ return.',
    'La deuda cuesta más de lo que rinde el negocio: no te endeudes más por ahora.': 'Debt costs more than the business earns: do not borrow more for now.',
    'Cada euro prestado rinde más de lo que cuesta: endeudarse para invertir puede tener sentido.': 'Each borrowed euro earns more than it costs: borrowing to invest may make sense.',
    'Puedes atender los pagos del año con lo que cobrarás y venderás: buen momento para pedir descuentos por pronto pago a proveedores.': 'You can meet this year’s payments with what you will collect and sell: a good time to ask suppliers for early-payment discounts.',
    'Está por encima de 2: puede haber dinero ocioso que podría rendir más (invertir, amortizar deuda cara o negociar descuentos por pronto pago).': 'It is above 2: there may be idle money that could earn more (invest, repay expensive debt or negotiate early-payment discounts).',
    'Puedes pagar las deudas a corto sin depender de vender el almacén.': 'You can pay short-term debts without relying on selling stock.',
    'Tienes dinero en el banco para imprevistos sin tener que pedir crédito.': 'You have money in the bank for the unexpected without needing credit.',
    'Tienes colchón: lo que vas a cobrar a corto supera lo que debes pagar a corto.': 'You have a cushion: what you will collect in the short term exceeds what you must pay in the short term.',
    'El colchón es proporcionado a tus deudas a corto.': 'The cushion is in proportion to your short-term debts.',
    'La actividad diaria se financia con recursos estables, no con crédito a corto.': 'Day-to-day activity is financed with stable funds, not short-term credit.',
    'La deuda está en una proporción sana respecto a tus fondos propios: los bancos lo verán bien si necesitas financiación.': 'Debt is in a healthy proportion to your own funds: banks will view it well if you need financing.',
    'Por debajo del 40 %: casi todo se financia con dinero propio. Es seguro, pero quizá podrías crecer con algo de deuda barata.': 'Below 40%: almost everything is financed with own funds. It is safe, but you could perhaps grow with some cheap debt.',
    'Dependes poco de los acreedores: tienes margen para negociar con bancos.': 'You depend little on creditors: you have room to negotiate with banks.',
    'Los bienes del negocio cubren con holgura todas sus deudas.': 'The business’s assets comfortably cover all its debts.',
    'La mayor parte de tu deuda vence a largo plazo: menos presión de pagos en el año.': 'Most of your debt is long-term: less payment pressure this year.',
    'Tus bienes duraderos están financiados con dinero estable, como debe ser.': 'Your long-term assets are financed with stable money, as they should be.',
    'La actividad cubre los intereses con holgura.': 'The business covers interest comfortably.',
    'Podrías devolver tu deuda bancaria en pocos años con lo que genera el negocio: tienes capacidad para financiarte si lo necesitas.': 'You could repay your bank debt in a few years from what the business generates: you have capacity to borrow if you need to.',
    'Cobras a tiempo: tu dinero no se queda parado en los clientes.': 'You get paid on time: your money is not stuck with customers.',
    'Pagas en plazo: buena relación con proveedores y margen para negociar.': 'You pay on time: good relations with suppliers and room to negotiate.',
    'El negocio genera recursos para devolver deuda, invertir o repartir.': 'The business generates funds to repay debt, invest or distribute.',
    'Cada euro vendido deja recursos suficientes para crecer con fondos propios.': 'Each euro sold leaves enough funds to grow with your own resources.',
    'Las ventas crecen: es buen momento para consolidar clientes y revisar precios.': 'Sales are growing: a good time to consolidate customers and review prices.',
    'El indicador estadístico no anticipa problemas graves.': 'The statistical indicator does not anticipate serious problems.',

    // Diagnóstico: acciones
    'Revisa los precios de los productos o servicios con menos margen.': 'Review the prices of your lowest-margin products or services.',
    'Recorta o renegocia los gastos fijos que no aportan ventas (alquileres, suscripciones, seguros).': 'Cut or renegotiate fixed costs that do not bring in sales (rent, subscriptions, insurance).',
    'Céntrate en los clientes y productos más rentables.': 'Focus on your most profitable customers and products.',
    'Sube precios donde el cliente valora más tu servicio, aunque sea un poco: cada punto va directo al margen.': 'Raise prices where customers value your service most, even slightly: every point goes straight to margin.',
    'Negocia con proveedores (volumen, pronto pago, otro proveedor).': 'Negotiate with suppliers (volume, early payment, another supplier).',
    'Revisa los gastos de explotación uno a uno y elimina los que no son necesarios.': 'Review operating expenses one by one and remove the unnecessary ones.',
    'Mejora el margen por precio o por coste de compra.': 'Improve margin through price or purchase cost.',
    'Aprovecha mejor lo que ya tienes (maquinaria, local, vehículos) antes de invertir más.': 'Make better use of what you already have (machinery, premises, vehicles) before investing more.',
    'Revisa si hay líneas de negocio que pierden dinero.': 'Check whether any business lines are losing money.',
    'Primero mejora el margen de la actividad (precios y costes).': 'First improve your operating margin (prices and costs).',
    'Si pagas muchos intereses, estudia refinanciar la deuda a un tipo menor.': 'If you pay a lot of interest, consider refinancing debt at a lower rate.',
    'Revisa con tu asesora la planificación fiscal del ejercicio.': 'Review this year’s tax planning with your advisor.',
    'Compara ofertas de otros bancos y negocia el tipo de interés.': 'Compare offers from other banks and negotiate the interest rate.',
    'Amortiza primero la deuda más cara si tienes caja de sobra.': 'Repay the most expensive debt first if you have spare cash.',
    'Evita financiar el día a día con pólizas o descubiertos, que son lo más caro.': 'Avoid financing day-to-day costs with credit lines or overdrafts, which are the most expensive.',
    'Calcula cuántas ventas más necesitas para cubrirlo y ponte un objetivo mensual.': 'Work out how many more sales you need to cover it and set a monthly target.',
    'Baja costes fijos para que el punto de equilibrio baje.': 'Lower fixed costs so the break-even point comes down.',
    'Sube precios o mejora el margen de cada venta.': 'Raise prices or improve the margin on each sale.',
    'Aumenta ventas con los clientes actuales (más servicios, renovaciones).': 'Increase sales with existing customers (more services, renewals).',
    'Convierte costes fijos en variables cuando se pueda (colaboradores en lugar de estructura fija).': 'Turn fixed costs into variable ones where possible (freelancers instead of fixed structure).',
    'Mejora el margen de cada venta.': 'Improve the margin on each sale.',
    'Mejora el margen de explotación (precios y costes).': 'Improve the operating margin (prices and costs).',
    'Vende o pon a trabajar los bienes que no se usan (vehículos, maquinaria, local de más).': 'Sell or put to work assets you do not use (vehicles, machinery, spare premises).',
    'Reduce el dinero parado en clientes y almacén.': 'Reduce money tied up in customers and stock.',
    'Mejora primero la rentabilidad de la actividad (ROA).': 'First improve the return on the business (ROA).',
    'Si la deuda cuesta menos de lo que rinde el negocio, financiar parte con deuda puede mejorarla, con prudencia.': 'If debt costs less than the business earns, financing part with debt can improve it, with caution.',
    'Revisa si hay fondos propios ociosos que podrían rendir más.': 'Check whether there are idle own funds that could earn more.',
    'Renegocia el tipo de interés o amortiza la deuda más cara.': 'Renegotiate the interest rate or repay the most expensive debt.',
    'Mejora la rentabilidad de la actividad antes de pedir más financiación.': 'Improve the business’s return before seeking more financing.',
    'Renegocia o refinancia la deuda a un tipo menor.': 'Renegotiate or refinance the debt at a lower rate.',
    'No pidas más financiación hasta que la actividad rinda más de lo que cuesta.': 'Do not seek more financing until the business earns more than it costs.',
    'Mejora el margen de explotación.': 'Improve the operating margin.',
    'Pasa deuda de corto a largo plazo (préstamo a varios años en lugar de póliza).': 'Move debt from short to long term (a multi-year loan instead of a credit line).',
    'Cobra antes a tus clientes: factura al momento y reclama los vencidos.': 'Get paid sooner: invoice straight away and chase overdue amounts.',
    'Si eres sociedad, valora una aportación de los socios o no repartir dividendos este año.': 'If you are a company, consider a contribution from the shareholders or not paying dividends this year.',
    'Reduce el almacén: liquida el material que no rota.': 'Reduce stock: clear slow-moving items.',
    'Cobra antes a tus clientes.': 'Get paid sooner by your customers.',
    'Alarga los plazos de las deudas a corto.': 'Extend the terms of short-term debts.',
    'Haz una previsión de cobros y pagos de los próximos 3 meses.': 'Prepare a forecast of receipts and payments for the next 3 months.',
    'Reclama los cobros pendientes y ofrece pago con tarjeta o domiciliación.': 'Chase outstanding receipts and offer card payment or direct debit.',
    'Ten una póliza de crédito pactada solo como reserva, no para el día a día.': 'Keep an agreed credit line as a reserve only, not for day-to-day costs.',
    'Convierte deuda a corto en préstamo a largo plazo.': 'Convert short-term debt into a long-term loan.',
    'No pagues inversiones (vehículos, maquinaria) con dinero del día a día: usa financiación a largo.': 'Do not pay for investments (vehicles, machinery) with day-to-day money: use long-term financing.',
    'Refuerza los fondos propios (no repartir beneficios, aportación de socios).': 'Strengthen own funds (retain profits, shareholder contributions).',
    'Alarga los plazos de la deuda.': 'Extend debt terms.',
    'Mejora el cobro a clientes.': 'Improve collections from customers.',
    'Reinvierte beneficios en el negocio en lugar de repartirlos.': 'Reinvest profits in the business instead of distributing them.',
    'Reduce lo que necesita la actividad: cobra antes y ten menos almacén.': 'Reduce what the business needs: collect sooner and hold less stock.',
    'Pide financiación a largo plazo para cubrir el hueco en lugar de pólizas.': 'Seek long-term financing to cover the gap instead of credit lines.',
    'Negocia con proveedores pagar a 60 días (el máximo legal).': 'Negotiate 60-day payment terms with suppliers (the legal maximum).',
    'No asumas deuda nueva hasta bajar la actual.': 'Do not take on new debt until you reduce the current debt.',
    'Destina parte del beneficio a devolver deuda y a reforzar fondos propios.': 'Use part of the profit to repay debt and strengthen own funds.',
    'Si eres sociedad, valora una ampliación de capital o una aportación de socios.': 'If you are a company, consider a capital increase or a shareholder contribution.',
    'Reinvierte beneficios en lugar de repartirlos.': 'Reinvest profits instead of distributing them.',
    'Reduce la deuda con lo que genera el negocio.': 'Reduce debt with what the business generates.',
    'Si eres sociedad, refuerza el capital.': 'If you are a company, strengthen the share capital.',
    'Reduce deudas antes de asumir otras nuevas.': 'Reduce debts before taking on new ones.',
    'Refuerza los fondos propios.': 'Strengthen own funds.',
    'Revisa si hay pérdidas acumuladas que compensar.': 'Check whether there are accumulated losses to offset.',
    'Refinancia la deuda a corto en un préstamo a largo.': 'Refinance short-term debt into a long-term loan.',
    'Evita usar pólizas y tarjetas para financiar inversiones.': 'Avoid using credit lines and cards to finance investments.',
    'Negocia aplazamientos con proveedores y acreedores.': 'Negotiate deferrals with suppliers and creditors.',
    'Pasa a largo plazo la financiación de las inversiones que hiciste con dinero a corto.': 'Move to long-term financing the investments you made with short-term money.',
    'Vende el inmovilizado que no usas.': 'Sell fixed assets you do not use.',
    'Renegocia el tipo de interés o cambia de entidad.': 'Renegotiate the interest rate or change bank.',
    'Amortiza anticipadamente la deuda más cara.': 'Repay the most expensive debt early.',
    'Mejora el resultado de la actividad.': 'Improve the operating result.',
    'No pidas más financiación hasta reducir la actual.': 'Do not seek more financing until you reduce the current one.',
    'Destina el excedente de caja a devolver deuda.': 'Use surplus cash to repay debt.',
    'Mejora el EBITDA (precios, costes).': 'Improve EBITDA (prices, costs).',
    'Factura en cuanto entregas y pon la fecha de vencimiento en la factura.': 'Invoice as soon as you deliver and put the due date on the invoice.',
    'Ofrece domiciliación, tarjeta o un pequeño descuento por pronto pago.': 'Offer direct debit, card payment or a small early-payment discount.',
    'Reclama los vencidos a los pocos días y valora pedir anticipos en trabajos grandes.': 'Chase overdue amounts within a few days and consider asking for deposits on large jobs.',
    'Haz una previsión de pagos para no retrasarte: pasar de 60 días incumple la ley de morosidad.': 'Plan your payments so you are not late: going beyond 60 days breaches the late-payment law.',
    'Negocia calendarios de pago con los proveedores a los que debes más.': 'Agree payment schedules with the suppliers you owe most.',
    'Si te falta caja, busca financiación a largo en lugar de retrasar pagos.': 'If you are short of cash, seek long-term financing instead of paying late.',
    'Mejora el margen de la actividad.': 'Improve the operating margin.',
    'Reduce gastos que no aportan ventas.': 'Cut expenses that do not bring in sales.',
    'Revisa si conviene aplazar inversiones hasta recuperar la generación de caja.': 'Consider postponing investments until cash generation recovers.',
    'Sube márgenes por precio o compras.': 'Raise margins through price or purchasing.',
    'Controla los gastos generales.': 'Keep overheads under control.',
    'Evita ventas con margen negativo.': 'Avoid sales with a negative margin.',
    'Analiza qué clientes o productos han caído y por qué.': 'Analyse which customers or products have fallen and why.',
    'Contacta con clientes antiguos y ofrece servicios complementarios a los actuales.': 'Contact former customers and offer extra services to current ones.',
    'Revisa tu presencia comercial (web, redes, recomendaciones).': 'Review your commercial presence (website, social media, referrals).',
    'Habla con tu asesora cuanto antes para revisar liquidez, deuda y resultados.': 'Talk to your advisor as soon as possible to review liquidity, debt and results.',
    'Prepara un plan de tesorería a 6 meses.': 'Prepare a 6-month cash plan.',
    'Refuerza los fondos propios y reduce la deuda a corto.': 'Strengthen own funds and reduce short-term debt.',

    // --- Ventas y gastos (desglose) ---
    'Tus ventas y tus gastos': 'Your sales and expenses',
    'Ventas por producto o servicio': 'Sales by product or service',
    'Tus gastos más altos': 'Your largest expenses',
    'Ver el detalle de cada gasto': 'See each expense in detail',
    'Para vender más': 'To sell more',
    'Para gastar menos': 'To spend less',
    'No hay gastos destacados.': 'No notable expenses.',
    'El margen se calcula con los costes desglosados con el mismo número en el grupo 60.': 'The margin is calculated using the costs broken down under the same number in group 60.',
    'Dependes mucho de un solo producto': 'You depend heavily on a single product',
    'Desglosa tus ventas por producto o servicio': 'Break down your sales by product or service',
    'Si tu contabilidad separa cada producto o servicio en su propia subcuenta del 70 (por ejemplo 705.1, 705.2), aquí verás cuál vende más y cuál deja más margen.': 'If your accounts give each product or service its own 70 sub-account (for example 705.1, 705.2), you will see here which sells most and which leaves the most margin.',
    'Compras de mercaderías': 'Purchases of goods',
    'Compras de materias primas': 'Purchases of raw materials',
    'Compras de otros aprovisionamientos': 'Other supplies',
    'Trabajos de otras empresas (subcontratas)': 'Subcontracted work',
    'Variación de existencias': 'Change in inventory',
    'Alquileres': 'Rent',
    'Reparaciones y conservación': 'Repairs and maintenance',
    'Servicios de profesionales independientes': 'Independent professional services',
    'Transportes': 'Transport',
    'Seguros': 'Insurance',
    'Comisiones bancarias': 'Bank charges',
    'Publicidad y relaciones públicas': 'Advertising and public relations',
    'Suministros (luz, agua, teléfono…)': 'Utilities (electricity, water, phone…)',
    'Otros servicios': 'Other services',
    'Otros tributos (IBI, tasas…)': 'Other taxes (property tax, fees…)',
    'Sueldos y salarios': 'Wages and salaries',
    'Indemnizaciones': 'Severance pay',
    'Seguridad Social a cargo de la empresa': 'Employer Social Security',
    'Otros gastos sociales': 'Other staff costs',
    'Otros gastos de gestión': 'Other management expenses',
    'Gastos financieros (intereses)': 'Finance costs (interest)',
    'Pérdidas y gastos excepcionales': 'Exceptional losses and expenses',
    'Deterioros (clientes que no pagan…)': 'Impairments (customers who do not pay…)',
    'Amortizaciones': 'Depreciation',
    'Pide presupuesto a otro proveedor al menos una vez al año.': 'Get a quote from another supplier at least once a year.',
    'Negocia descuento por volumen o por pronto pago.': 'Negotiate volume or early-payment discounts.',
    'Revisa las mermas y el material que caduca o no se vende.': 'Review waste and stock that expires or does not sell.',
    'Compara proveedores y agrupa pedidos.': 'Compare suppliers and group orders.',
    'Negocia precio por volumen anual.': 'Negotiate an annual volume price.',
    'Controla el desperdicio en producción.': 'Control waste in production.',
    'Centraliza las compras pequeñas en un solo proveedor.': 'Centralise small purchases with a single supplier.',
    'Revisa qué consumibles se pueden reducir.': 'Review which consumables can be reduced.',
    'Compara si te sale más barato hacerlo con tu equipo.': 'Check whether it is cheaper to do it with your own team.',
    'Pide varias ofertas antes de cada encargo grande.': 'Get several quotes before each large order.',
    'Renegocia el alquiler al renovar o pide una bonificación por permanencia.': 'Renegotiate the rent on renewal or ask for a loyalty discount.',
    'Valora si necesitas todo el espacio o puedes compartirlo.': 'Consider whether you need all the space or could share it.',
    'Haz mantenimiento preventivo: sale más barato que reparar.': 'Do preventive maintenance: it is cheaper than repairs.',
    'Contrata un mantenimiento anual con precio cerrado.': 'Take out an annual maintenance contract at a fixed price.',
    'Revisa qué servicios externos podrías agrupar o internalizar.': 'Review which external services you could group or bring in-house.',
    'Pide presupuesto cerrado en lugar de por horas.': 'Ask for a fixed quote instead of hourly rates.',
    'Agrupa los envíos y negocia tarifa anual con una sola empresa.': 'Group shipments and negotiate an annual rate with one company.',
    'Repercute el coste del envío en el precio o pon un pedido mínimo.': 'Pass shipping costs into the price or set a minimum order.',
    'Pide a tu corredor una revisión anual de las pólizas: a veces hay coberturas duplicadas.': 'Ask your broker for an annual policy review: cover is sometimes duplicated.',
    'Compara con otra aseguradora antes de renovar.': 'Compare with another insurer before renewing.',
    'Pide al banco que te quite comisiones de mantenimiento y transferencias.': 'Ask your bank to waive account and transfer fees.',
    'Compara con un banco o cuenta para empresas sin comisiones.': 'Compare with a fee-free business bank or account.',
    'Revisa la comisión del TPV si cobras con tarjeta.': 'Review your card terminal fee if you take card payments.',
    'Mide qué canal te trae clientes y quita el resto.': 'Measure which channel brings you customers and drop the rest.',
    'Prioriza lo que funciona: recomendaciones, Google Business, redes con resultados.': 'Prioritise what works: referrals, Google Business, social media that gets results.',
    'Revisa la potencia contratada y la tarifa de la luz.': 'Review your contracted power and electricity tariff.',
    'Compara tarifas de teléfono e internet: suelen bajar cada año.': 'Compare phone and internet tariffs: they usually go down every year.',
    'Valora placas solares si el local es propio.': 'Consider solar panels if you own the premises.',
    'Revisa las suscripciones y programas que pagas cada mes y cancela los que no usas.': 'Review the subscriptions and software you pay for monthly and cancel those you do not use.',
    'Agrupa material de oficina y gastos de viaje.': 'Group office supplies and travel expenses.',
    'Comprueba si te puedes aplicar alguna bonificación municipal.': 'Check whether you qualify for any local council discount.',
    'Revisa que las tasas correspondan a lo que usas.': 'Check that fees match what you use.',
    'Revisa si hay bonificaciones o reducciones de cotización por las contrataciones.': 'Check whether there are Social Security discounts or reductions for your hires.',
    'Organiza turnos y tareas para evitar horas extra.': 'Organise shifts and tasks to avoid overtime.',
    'Valora la formación bonificada para ganar productividad.': 'Consider subsidised training to boost productivity.',
    'Pregunta a tu asesora por las bonificaciones de contratación vigentes.': 'Ask your advisor about current hiring incentives.',
    'Revisa que los grupos de cotización y los epígrafes de accidentes son correctos.': 'Check that contribution groups and accident insurance codes are correct.',
    'Renegocia el tipo de interés o cambia de banco.': 'Renegotiate the interest rate or change bank.',
    'Amortiza primero la deuda más cara.': 'Repay the most expensive debt first.',
    'Evita financiar el día a día con pólizas o descubiertos.': 'Avoid financing day-to-day costs with credit lines or overdrafts.',
    'Pide anticipos o garantías a los clientes nuevos.': 'Ask new customers for deposits or guarantees.',
    'Reclama los impagos en cuanto vencen.': 'Chase unpaid invoices as soon as they fall due.',

    // --- Ingresos y gastos por mes (libro mayor) ---
    'Mes': 'Month',
    'Otros ingresos': 'Other income',
    'Gastos': 'Expenses',
    'Diferencia': 'Difference',
    'Total': 'Total',
    'De dónde vienen tus ingresos:': 'Where your income comes from:',
    'Ventas y prestación de servicios': 'Sales and services',
    'Trabajos realizados para la empresa': 'Own work capitalised',
    'Otros ingresos de gestión (alquileres, comisiones, servicios diversos…)': 'Other operating income (rent, commissions, sundry services…)',
    'Subvenciones, donaciones y legados': 'Grants, donations and bequests',
    'Ingresos financieros (intereses, dividendos…)': 'Finance income (interest, dividends…)',
    'Beneficios del inmovilizado e ingresos excepcionales': 'Gains on fixed assets and exceptional income',
    'Excesos y aplicaciones de provisiones y deterioros': 'Excess and release of provisions and impairments',
    '«Ventas» es solo el grupo 70 (con devoluciones y descuentos restados); el resto del grupo 7 va en «Otros ingresos».': '“Sales” is account group 70 only (net of returns and discounts); the rest of group 7 is under “Other income”.',
    'Diferencia = ventas + otros ingresos − gastos, sin el impuesto sobre beneficios. Sale del libro mayor: si algún gasto se apunta una vez al año (amortizaciones, regularizaciones), cae entero en ese mes.': 'Difference = sales + other income − expenses, before corporate/income tax. Taken from the general ledger: if an expense is booked once a year (depreciation, adjustments), it all falls in that month.',
    'Algunos gastos se apuntan de una vez (amortizaciones, seguros anuales, pagas extra), así que mira el año completo antes de alarmarte.': 'Some expenses are booked in one go (depreciation, annual insurance, bonus payments), so look at the whole year before worrying.',
    'Conviene preparar una campaña o una oferta antes de esas fechas, y guardar liquidez de los meses fuertes.': 'It is worth preparing a campaign or an offer before those dates, and keeping cash from the strong months.',

    // --- Mis impuestos ---
    'Todo lo que se ha presentado por ti, ordenado por trimestres: cada declaración con su PDF para descargar, y los justificantes de pago y aplazamientos. Al final, el resumen de lo que has pagado en el año.': 'Everything filed on your behalf, organised by quarter: each tax return with its PDF to download, plus payment receipts and deferrals. At the end, a summary of what you paid in the year.',
    '+ Subir una declaración': '+ Upload a tax return',
    'Si has presentado tú alguna declaración, súbela aquí para que quede junto a las demás. Tu asesora la verá.': 'If you filed a return yourself, upload it here so it sits with the others. Your advisor will see it.',
    'PDF de la declaración (máximo 20 MB)': 'Tax return PDF (max. 20 MB)',
    'Modelo': 'Form',
    'Año': 'Year',
    'Importe del resultado (€)': 'Result amount (€)',
    'Subir': 'Upload',
    'Resumen de tus impuestos': 'Your tax summary',
    'Pedir al asistente que analice mis impuestos': 'Ask the assistant to analyse my taxes',
    'Trámites hechos por tu asesora': 'Procedures handled by your advisor',
    'Altas y cambios en Hacienda (modelo 036), Seguridad Social y otros trámites, con su documento para descargar.': 'Registrations and changes with the Tax Agency (form 036), Social Security and other procedures, with their document to download.',
    'Tu estrategia fiscal': 'Your tax strategy',
    'Ideas para ahorrar impuestos o aprovechar ayudas, elegidas según tu forma jurídica, tu comunidad y tu actividad a partir de las publicaciones oficiales. Son orientativas: antes de aplicar ninguna, reúnete con tu asesora.': 'Ideas to save tax or take advantage of grants, chosen for your legal form, your region and your activity from official publications. They are for guidance only: meet your advisor before applying any of them.',
    'Noticias que te afectan': 'News that affects you',
    'Novedades fiscales, contables, laborales y de ayudas seleccionadas para tu forma jurídica, tu comunidad y tu actividad.': 'Tax, accounting, employment and grant news selected for your legal form, your region and your activity. Official texts are in Spanish.',
    'Anual': 'Annual',
    'A ingresar': 'To pay',
    'A devolver': 'Refund due',
    'A compensar': 'To carry forward',
    'Sin importe': 'Nil return',
    'Otro modelo': 'Other form',
    'Leyendo el PDF…': 'Reading the PDF…',
    'No he podido leer el PDF. Rellena los datos a mano.': 'I could not read the PDF. Please fill in the details by hand.',
    'Adjunta el PDF de la declaración.': 'Attach the tax return PDF.',
    'El PDF supera 20 MB.': 'The PDF is larger than 20 MB.',
    'Declaración subida. Tu asesora también la ve.': 'Tax return uploaded. Your advisor can see it too.',
    'Todavía no hay declaraciones. Cuando tu asesora suba las que presenta por ti, aquí las tendrás ordenadas por trimestres para descargarlas cuando quieras.': 'There are no tax returns yet. When your advisor uploads the ones filed for you, you will find them here by quarter, ready to download.',
    'Elige el modelo.': 'Choose the form.',
    'El ejercicio debe ser un año (p. ej. 2026).': 'The financial year must be a year (e.g. 2026).',
    'Elige el periodo (1T…4T, 1P…3P, 0A para anual o el mes).': 'Choose the period (1T…4T for quarters, 1P…3P, 0A for annual, or the month).',
    'Elige el resultado.': 'Choose the result.',
    'El importe va siempre en positivo; el signo lo da el resultado.': 'The amount is always positive; the result sets the sign.',
    'Pon el importe del resultado (en positivo).': 'Enter the result amount (as a positive number).',
    'Descargar': 'Download',
    'Borrar': 'Delete',
    'presentada': 'filed',
    'Tu asesora:': 'Your advisor:',
    'Sin documentos.': 'No documents.',
    'Declaración': 'Tax return',
    'Justificante de pago': 'Payment receipt',
    'Solicitud de aplazamiento o fraccionamiento': 'Request to defer or pay in instalments',
    'Concesión de aplazamiento o fraccionamiento': 'Deferral or instalment plan granted',
    'Trámite censal (036)': 'Tax registration procedure (036)',
    'Otro documento': 'Other document',
    'Documento': 'Document',
    'Declaraciones anuales': 'Annual returns',
    'Otros documentos del año': 'Other documents for the year',
    // Modelos y conceptos
    'IVA trimestral': 'Quarterly VAT',
    'Resumen anual del IVA': 'Annual VAT summary',
    'Pago fraccionado del IRPF (estimación directa)': 'Income tax instalment (direct assessment)',
    'Pago fraccionado del IRPF (módulos)': 'Income tax instalment (flat-rate modules)',
    'Declaración de la Renta': 'Personal income tax return',
    'Impuesto sobre Sociedades': 'Corporate income tax',
    'Pago fraccionado de Sociedades': 'Corporate tax instalment',
    'Retenciones de trabajadores y profesionales': 'Withholding on employees and professionals',
    'Retenciones del alquiler': 'Withholding on rent',
    'Retenciones de capital mobiliario': 'Withholding on investment income',
    'Resumen anual de retenciones (111)': 'Annual withholding summary (111)',
    'Resumen anual de retenciones del alquiler (115)': 'Annual rent withholding summary (115)',
    'Declaración censal (alta, cambios o baja)': 'Tax registration form (registration, changes or deregistration)',
    'Operaciones con terceros': 'Transactions with third parties',
    'Operaciones intracomunitarias': 'Intra-EU transactions',
    'Base imponible de tus ventas': 'Taxable base of your sales',
    'IVA de tus ventas (devengado)': 'VAT on your sales (output VAT)',
    'Base imponible del año': 'Taxable base for the year',
    'IVA devengado del año': 'Output VAT for the year',
    'Rendimiento neto acumulado': 'Cumulative net income',
    'Pago fraccionado (20 %)': 'Instalment (20%)',
    'Rendimiento neto de módulos': 'Net income under modules',
    'Pago fraccionado': 'Instalment',
    'Base liquidable': 'Taxable income',
    'Cuota líquida': 'Net tax due',
    'Base imponible': 'Taxable base',
    'Cuota íntegra': 'Gross tax due',
    'Base del pago fraccionado': 'Instalment base',
    'Importe de las rentas pagadas': 'Amount of payments made',
    'Retenciones ingresadas': 'Withholding paid',
    'Alquileres pagados': 'Rent paid',
    'Rentas pagadas': 'Income paid',
    'Rentas del año': 'Income for the year',
    'Retenciones del año': 'Withholding for the year',
    'Alquileres del año': 'Rent for the year',
    'IVA': 'VAT',
    'IRPF': 'Income tax',
    'Sociedades': 'Corporate tax',
    'Retenciones': 'Withholding',
    // Análisis de impuestos
    'Ideas para pagar menos impuestos': 'Ideas to pay less tax',
    'Por qué te lo decimos:': 'Why we suggest it:',
    '(texto consolidado en el BOE)': '(consolidated text in the Official State Gazette)',
    'Con las declaraciones que hay ahora no vemos ninguna idea clara. Cuantas más declaraciones subamos, mejor podremos orientarte.': 'With the returns available now we see no clear idea. The more returns we upload, the better we can guide you.',
    'Cambios recientes que tocan tus impuestos': 'Recent changes affecting your taxes',
    'fuente oficial': 'official source',
    'Si alguno te afecta, tu asesora te lo explicará antes de que entre en vigor.': 'If any affects you, your advisor will explain it before it comes into force.',
    'Estrategia orientativa. Se recomienda, antes de implementarla, tener una reunión con la asesora Marleny Gómez.': 'Guidance only. Before putting it into practice, we recommend a meeting with your advisor, Marleny Gómez.',
    'Pide la devolución del IVA en lugar de compensarlo': 'Claim the VAT refund instead of carrying it forward',
    'En la última declaración del año puedes pedir que Hacienda te devuelva el IVA a tu favor, en vez de dejarlo para compensar el año siguiente. Así recuperas ese dinero antes.': 'In the last return of the year you can ask the Tax Agency to refund the VAT in your favour, instead of carrying it forward to next year. That way you get the money back sooner.',
    'Valora el registro de devolución mensual del IVA (REDEME)': 'Consider the monthly VAT refund register (REDEME)',
    'Si sueles tener IVA a tu favor, inscribirte en este registro permite pedir la devolución cada mes en lugar de esperar al final del año. Implica presentar el IVA mensualmente y el SII, así que hay que valorar si compensa.': 'If you often have VAT in your favour, joining this register lets you claim the refund every month instead of waiting until the end of the year. It means filing VAT monthly and using the SII system, so it needs weighing up.',
    'Estás adelantando más IRPF del necesario': 'You are prepaying more income tax than necessary',
    'Tus pagos trimestrales del modelo 130 superan con mucho lo que de verdad te tocaba pagar. Si eres profesional y al menos el 70 % de tus ingresos del año anterior llevaron retención en factura, no estás obligado a presentar el 130. Si no es tu caso, conviene revisar contigo los gastos que se están teniendo en cuenta cada trimestre.': 'Your quarterly form 130 payments far exceed what you actually had to pay. If you are a professional and at least 70% of last year’s income had withholding on the invoice, you do not have to file form 130. If that is not your case, it is worth reviewing with you the expenses being counted each quarter.',
    'Aportaciones a planes de pensiones': 'Pension plan contributions',
    'Lo que aportes a planes de pensiones reduce tu base imponible del IRPF, con unos límites anuales. Los autónomos tienen además un límite adicional para los planes de empleo simplificados. Solo cuenta lo aportado antes de que acabe el año.': 'Pension plan contributions reduce your income tax base, within annual limits. Self-employed people also have an extra limit for simplified employment plans. Only contributions made before the year ends count.',
    'Revisa que deduces todos los gastos de tu actividad': 'Make sure you deduct all your business expenses',
    'Reserva de capitalización': 'Capitalisation reserve',
    'Si la sociedad aumenta sus fondos propios (no repartiendo beneficios) y dota una reserva que no se toca durante unos años, puede reducir la base imponible del Impuesto sobre Sociedades.': 'If the company increases its equity (by not distributing profits) and sets aside a reserve that stays untouched for some years, it can reduce its corporate tax base.',
    'Reserva de nivelación (empresas de reducida dimensión)': 'Levelling reserve (small companies)',
    'Las empresas pequeñas pueden reducir la base imponible de un año dotando una reserva que compensará posibles pérdidas de los años siguientes. Es un aplazamiento del impuesto que da liquidez.': 'Small companies can reduce one year’s tax base by setting aside a reserve to offset possible losses in the following years. It is a tax deferral that improves liquidity.',
    'Planifica las inversiones antes del cierre': 'Plan investments before year end',
    'Las empresas de reducida dimensión pueden amortizar más deprisa sus inversiones nuevas en inmovilizado (hasta el doble del coeficiente de las tablas), lo que adelanta el gasto fiscal. Si tenías previsto invertir, hacerlo antes del cierre puede adelantar el ahorro.': 'Small companies can depreciate new fixed-asset investments faster (up to twice the table rate), which brings the tax deduction forward. If you were planning to invest, doing so before year end can bring the saving forward.',
    'Revisa la forma de calcular los pagos fraccionados (202)': 'Review how instalments (202) are calculated',
    'La sociedad está adelantando más de lo que luego le toca pagar. Según su tamaño, puede elegir calcular los pagos sobre la cuota del último impuesto o sobre el resultado real de cada periodo, y una opción puede ajustarse mejor que otra.': 'The company is prepaying more than it ends up owing. Depending on its size, it can calculate instalments on the last tax bill or on the actual result of each period, and one option may fit better than the other.',
    'Reunión de planificación fiscal antes del cierre del año': 'Tax planning meeting before year end',
    'Tus impuestos han subido bastante. Muchas medidas (reservas, inversiones, aportaciones, momento de facturar o de comprar) solo funcionan si se deciden antes del 31 de diciembre. Revisarlo en octubre o noviembre da margen para elegir.': 'Your taxes have gone up quite a lot. Many measures (reserves, investments, contributions, timing of invoices or purchases) only work if decided before 31 December. Reviewing it in October or November leaves room to choose.',
    'netos (lo ingresado menos lo devuelto)': 'net (paid minus refunded)',
    'Entre todos tus impuestos has pagado': 'Across all your taxes you have paid',
    'Ahorro estimado:': 'Estimated saving:',
    'Requisitos:': 'Requirements:',
    'Fuente oficial:': 'Official source:',
    'Plazo:': 'Deadline:',
    'Ahora mismo no hay estrategias para ti. Revisamos cada día las novedades oficiales y aparecerán aquí cuando alguna te pueda interesar.': 'There are no strategies for you right now. We check official updates every day and they will appear here when something may interest you.',
    'Todas': 'All',
    'Ayudas': 'Grants',
    'Fiscal': 'Tax',
    'Contable': 'Accounting',
    'Laboral': 'Employment',
    'Financiera': 'Financial',
    'No hay noticias para tu perfil todavía.': 'There is no news for your profile yet.',
    // Trámites (036)
    'Alta en el censo': 'Registration in the tax census',
    'Baja en el censo': 'Deregistration from the tax census',
    'Modificación censal': 'Change in tax registration',
    'Solicitud de NIF': 'Tax ID (NIF) application',
    'Alta en el censo de empresarios, profesionales y retenedores': 'Registration in the census of businesses, professionals and withholders',
    'Cambio de domicilio fiscal': 'Change of tax address',
    'Cambio en actividades económicas y locales': 'Change in business activities and premises',
    'Cambio en datos de IVA': 'Change in VAT details',
    'Cambio en datos de IRPF': 'Change in income tax details',
    'Cambio en datos del Impuesto sobre Sociedades': 'Change in corporate tax details',
    'Cambio en retenciones e ingresos a cuenta': 'Change in withholding and payments on account',
    'Cambio de representantes': 'Change of representatives',
    'Cese de todas las actividades (sin liquidación)': 'Cessation of all activities (without liquidation)',

    // --- Documentos ---
    'Documentos de tu empresa': 'Your business documents',
    'Guarda aquí los documentos importantes de tu negocio para tenerlos siempre a mano: alta de autónomo, escrituras, certificados o contratos. Las facturas no hace falta: siguen en tu Drive. Se guardan cifrados en un servidor de la Unión Europea, solo los ves tú y tu asesora, y cada descarga usa un enlace que caduca en un minuto.': 'Keep your important business documents here so they are always at hand: self-employment registration, deeds, certificates or contracts. No need for invoices: they stay in your Drive. They are stored encrypted on a server in the European Union, only you and your advisor can see them, and every download uses a link that expires in one minute.',
    'Tipo': 'Type',
    'Alta de autónomo o censal (036/037)': 'Self-employment or tax registration (036/037)',
    'Alta de autónomo o censal': 'Self-employment or tax registration',
    'Escrituras y estatutos': 'Deeds and articles of association',
    'Certificado (corriente de pago, titularidad…)': 'Certificate (tax compliance, account ownership…)',
    'Contrato (alquiler, préstamo, trabajadores…)': 'Contract (lease, loan, employees…)',
    'Licencia o permiso': 'Licence or permit',
    'Otro documento de empresa': 'Other business document',
    'Descripción o fecha': 'Description or date',
    'Archivos (PDF, foto o Word; máximo 20 MB cada uno)': 'Files (PDF, photo or Word; max. 20 MB each)',
    'Enviar': 'Send',
    'Guardados': 'Saved',
    'Facturas emitidas': 'Invoices issued',
    'Facturas recibidas': 'Invoices received',
    'Extracto del banco': 'Bank statement',
    'Nóminas y seguros sociales': 'Payslips and Social Security',
    'Justificante o notificación': 'Receipt or notice',
    'recibido': 'received',
    'revisado': 'reviewed',
    'Todavía no has guardado documentos.': 'You have not saved any documents yet.',
    'p. ej. Contrato del local 2026': 'e.g. Premises lease 2026',

    // --- Asistente ---
    'Pregunta sobre tu negocio': 'Ask about your business',
    'Responde con tus números ya revisados por tu asesora. Es orientativo: para decidir algo fiscal o legal, habla con ella. Tus preguntas quedan guardadas para que pueda revisarlas.': 'It answers using your figures already reviewed by your advisor. It is for guidance only: for tax or legal decisions, talk to her. Your questions are saved so she can review them.',
    '¿Cómo ha ido mi último periodo?': 'How did my last period go?',
    '¿Qué indicador debería mejorar primero?': 'Which indicator should I improve first?',
    '¿Qué pasaría si vendo un 10 % más?': 'What would happen if I sold 10% more?',
    '¿Qué impuestos tengo próximamente?': 'Which taxes are coming up?',
    '¿Cómo podría pagar menos impuestos?': 'How could I pay less tax?',
    'Tu pregunta': 'Your question',
    'Escribe tu pregunta…': 'Type your question…',
    'Preguntar': 'Ask',
    'Pensando con tus números… (puede tardar hasta un minuto)': 'Thinking with your figures… (this can take up to a minute)',
    'El asistente no está disponible ahora mismo. Inténtalo más tarde.': 'The assistant is not available right now. Please try again later.',

    // --- Mi cuenta ---
    'Cambiar contraseña': 'Change password',
    'Guardar': 'Save',
    'Doble factor (recomendado)': 'Two-factor authentication (recommended)',
    'Escanea este código con Google Authenticator, Microsoft Authenticator o similar y escribe el código que te muestre.': 'Scan this code with Google Authenticator, Microsoft Authenticator or similar and enter the code it shows.',
    'Si no puedes escanear, introduce esta clave:': 'If you cannot scan, enter this key:',
    'Código de 6 cifras': '6-digit code',
    'Activar': 'Turn on',
    'Código QR para la app de autenticación': 'QR code for the authenticator app',
    'Tus datos y tu privacidad': 'Your data and your privacy',
    'Tu asesora es la responsable de tus datos. Se guardan cifrados en servidores de la Unión Europea, cada acceso queda registrado y solo tú y ella podéis verlos. El asistente usa un servicio de inteligencia artificial que recibe únicamente tus cifras revisadas, nunca tu NIF, dirección ni teléfono.': 'Your advisor is the controller of your data. It is stored encrypted on servers in the European Union, every access is logged and only you and she can see it. The assistant uses an artificial intelligence service that receives only your reviewed figures, never your tax ID, address or phone number.',
    'Tu asesora es la responsable de tus datos. Se guardan cifrados en servidores de la Unión Europea, cada acceso queda registrado y solo pueden verlos tú y ella. El asistente usa un servicio de inteligencia artificial que recibe únicamente tus cifras revisadas, nunca tu NIF, dirección ni teléfono.': 'Your advisor is the controller of your data. It is stored encrypted on servers in the European Union, every access is logged and only you and she can see it. The assistant uses an artificial intelligence service that receives only your reviewed figures, never your tax ID, address or phone number.',
    'Para consultar, corregir o borrar tus datos, escribe a tu asesora.': 'To access, correct or delete your data, write to your advisor.',
    'Cerrar sesión': 'Sign out',
    'El doble factor está activado: al entrar te pediremos el código de tu móvil.': 'Two-factor authentication is on: we will ask for the code from your phone when you sign in.',
    'Añade una segunda llave: además de la contraseña, al entrar te pediremos un código de tu móvil. Así nadie puede entrar aunque averigüe tu contraseña.': 'Add a second key: besides your password, we will ask for a code from your phone when you sign in. That way nobody can get in even if they find out your password.',
    'Activar doble factor': 'Turn on two-factor authentication',
    'Doble factor activado.': 'Two-factor authentication turned on.',
    'Contraseña cambiada.': 'Password changed.',
    'Negocios con Claridad · Fiscal y financiero': 'Negocios con Claridad · Tax and finance',
    // --- Rediseño visual: gráficos y ayudas al pasar el ratón (2026-12-04) ---
    'Tu año mes a mes': 'Your year month by month',
    'Pasa el ratón (o el dedo) por cada mes para ver el detalle.': 'Hover (or tap) each month to see the details.',
    'Salud de tus indicadores': 'Health of your indicators',
    'van bien': 'on track',
    'Van bien': 'On track',
    'A vigilar': 'To watch',
    'A mejorar': 'To improve',
    'Sin referencia': 'No benchmark',
    'En qué se va tu dinero': 'Where your money goes',
    'en gastos': 'in expenses',
    'Resto de gastos': 'Other expenses',
    'Ha ganado peso frente al periodo anterior': 'Has gained weight on the previous period',
    'Cómo se reparten tus impuestos': 'How your taxes are split',
    'netos': 'net',
    'De cada 100 € que vendes': 'Out of every €100 you sell',
    'Compras y materiales': 'Purchases and materials',
    'Personal': 'Staff',
    'Otros gastos': 'Other expenses',
    'Amortizaciones, intereses e impuestos': 'Depreciation, interest and taxes',
    'Beneficio': 'Profit',
    'Lo que te queda al final': 'What you keep in the end',
    'Alquileres, suministros, servicios…': 'Rent, utilities, services…',
    'Lo que tiene tu negocio': 'What your business owns',
    'Inmovilizado (duradero)': 'Fixed assets (long-term)',
    'Corto plazo (almacén, clientes y bancos)': 'Short-term (stock, customers and bank)',
    'Locales, maquinaria, vehículos, equipos…': 'Premises, machinery, vehicles, equipment…',
    'Se convierte en dinero en menos de un año': 'Turns into cash within a year',
    'Cómo se financia': 'How it is financed',
    'Dinero propio': 'Own funds',
    'Capital, reservas y beneficios no repartidos': 'Capital, reserves and retained profits',
    'Deuda a largo plazo': 'Long-term debt',
    'Se devuelve en más de un año': 'Repaid over more than a year',
    'Deuda a corto plazo': 'Short-term debt',
    'Se paga en menos de un año': 'Paid within a year',
    'Vendido': 'Sold',
    'Gasto': 'Expense',
    'Neto pagado': 'Net paid',
    'Margen': 'Margin',
    // --- Entrada rediseñada ---
    'Tus números, claros.': 'Your numbers, clear.',
    'Tus impuestos, al día.': 'Your taxes, up to date.',
    'Tu espacio privado para ver cómo va tu negocio, qué impuestos vienen y qué te recomienda tu asesora, cuando quieras y desde cualquier dispositivo.': 'Your private space to see how your business is doing, which taxes are coming and what your advisor recommends, whenever you like and from any device.',
    'Datos cifrados en la Unión Europea': 'Data encrypted in the European Union',
    'Gráficos claros de tus ventas y gastos': 'Clear charts of your sales and expenses',
    'Avisos antes de cada plazo de impuestos': 'Reminders before every tax deadline',
    'Fiscal y financiero': 'Tax and finance',
    'IVA trimestral': 'Quarterly VAT',
    'Presentado ✓': 'Filed ✓',
    'Margen neto': 'Net margin',
    'Tu portal del cliente': 'Your client portal',
    'Tus números, tus impuestos y las recomendaciones de tu asesora, en un solo lugar privado y seguro. Entra cuando quieras, desde el ordenador o el móvil.': 'Your figures, your taxes and your advisor’s recommendations, in one private and secure place. Sign in whenever you like, from your computer or your phone.',
    'Próximo plazo': 'Next deadline',
    '20 de enero': '20 January',

    // --- IA del portal y subvenciones (2026-12-04) ---
    'Subvenciones': 'Grants',
    'Pregunta a la IA': 'Ask the AI',
    'Pregunta a la IA sobre tus números': 'Ask the AI about your figures',
    'Profundiza en cualquier cifra o indicador y prueba escenarios antes de decidir: la IA hace el cálculo con tus números revisados. Es orientativo.': 'Dig into any figure or indicator and try out scenarios before deciding: the AI does the maths with your reviewed figures. It is for guidance only.',
    '¿Qué pasaría si subo mis precios un 5 %?': 'What would happen if I raised my prices by 5%?',
    '¿Y si cobro a mis clientes 30 días antes?': 'What if my customers paid me 30 days earlier?',
    '¿Puedo permitirme contratar a una persona más?': 'Can I afford to hire one more person?',
    '¿Qué indicador debería mejorar primero y cómo?': 'Which indicator should I improve first, and how?',
    'Explícame lo que va bien y lo que conviene mejorar': 'Explain what is going well and what should improve',
    'Escribe tu escenario: «¿Qué pasaría si…?»': 'Describe your scenario: “What would happen if…?”',
    '¿Y si pido un préstamo de 20.000 € a 5 años?': 'What if I took out a €20,000 loan over 5 years?',
    'Responde con tus números ya revisados por tu asesora: escenarios, indicadores, impuestos, noticias o ayudas. Es orientativo: para decidir algo fiscal o legal, habla con ella. Tus preguntas quedan guardadas para que pueda revisarlas.': 'It answers using your figures already reviewed by your advisor: scenarios, indicators, taxes, news or grants. It is for guidance only: for tax or legal decisions, talk to her. Your questions are saved so she can review them.',
    'Volver a mis números': 'Back to my figures',
    'Hablando de:': 'Talking about:',
    'Pensando con tus números… (unos segundos)': 'Thinking with your figures… (a few seconds)',
    'Leyendo y pensando… (unos segundos)': 'Reading and thinking… (a few seconds)',
    'Perfecto, volvemos a tus números. ¿Qué quieres saber?': 'Great, back to your figures. What would you like to know?',
    '✦ Preguntar a la IA': '✦ Ask the AI',
    '¿Qué ideas saco?': 'What ideas can I take?',
    'Novedades fiscales, contables, laborales y de ayudas seleccionadas para tu forma jurídica, tu comunidad y tu actividad. Pulsa «Preguntar a la IA» en cualquiera para saber cómo te afecta, o pregunta abajo por todas a la vez.': 'Tax, accounting, employment and grant news selected for your legal form, your region and your activity. Press “Ask the AI” on any of them to find out how it affects you, or ask below about all of them at once.',
    'Pregunta por cualquier cifra o escenario: «¿Qué pasaría si…?»': 'Ask about any figure or scenario: “What would happen if…?”',
    'Pregunta a la IA sobre la actualidad': 'Ask the AI about current news',
    'Pregunta por las noticias fiscales, laborales, contables y financieras que te han llegado: qué cambia, cómo te afecta y qué podrías hacer para decidir mejor. La IA las cruza con los datos de tu negocio. Es orientativo.': 'Ask about the tax, employment, accounting and financial news you have received: what changes, how it affects you and what you could do to make better decisions. The AI cross-checks it with your business data. It is for guidance only.',
    '¿Qué novedad de las últimas me afecta más y por qué?': 'Which recent news affects me most, and why?',
    'Resúmeme las noticias fiscales en tres puntos': 'Sum up the tax news in three points',
    '¿Hay algún cambio laboral que deba tener en cuenta?': 'Is there any employment change I should bear in mind?',
    '¿Qué debería preparar antes de mi próximo trimestre?': 'What should I prepare before my next quarter?',
    '¿Alguna de estas novedades me ayuda a pagar menos impuestos?': 'Does any of this news help me pay less tax?',
    'Pregunta por una noticia o un cambio que hayas oído…': 'Ask about a news item or a change you have heard about…',
    'Volver a todas las noticias': 'Back to all the news',
    'Perfecto, volvemos a todas tus noticias. ¿Qué quieres saber?': 'Great, back to all your news. What would you like to know?',
    'Novedades fiscales, contables, laborales y de ayudas seleccionadas para tu forma jurídica, tu comunidad y tu actividad. Pulsa «Preguntar a la IA» en cualquiera para saber cómo te afecta y qué ideas puedes sacar de ella.': 'Tax, accounting, employment and grant news selected for your legal form, your region and your activity. Press “Ask the AI” on any of them to find out how it affects you and what ideas you can take from it.',
    'Noticias sobre subvenciones': 'Grant news',
    'Ayudas y subvenciones para empresas y autónomos publicadas en la Base de Datos Nacional de Subvenciones: las del Estado y las de tu comunidad autónoma. Se revisan solas varias veces al día. Abre la convocatoria oficial para ver los requisitos y el plazo.': 'Grants and aid for companies and the self-employed published in Spain’s National Grants Database: national ones and those from your region. They are checked automatically several times a day. Open the official call to see the requirements and the deadline.',
    'Buscar: digitalización, contratación, energía…': 'Search: digitalisation, hiring, energy…',
    'Buscar': 'Search',
    'Pregunta a la IA por las ayudas': 'Ask the AI about grants',
    'La IA revisa estas convocatorias y te dice cuáles podrían encajar con tu negocio y por qué. Es orientativo: tu asesora confirma los requisitos antes de pedir nada.': 'The AI reviews these calls and tells you which could suit your business and why. It is for guidance only: your advisor confirms the requirements before you apply for anything.',
    '¿Qué ayudas de esta lista encajan con mi negocio?': 'Which grants on this list suit my business?',
    '¿Hay ayudas para contratar personal?': 'Are there grants for hiring staff?',
    '¿Hay ayudas para digitalizar mi negocio?': 'Are there grants to digitalise my business?',
    'Del Estado': 'National',
    'De tu comunidad': 'From your region',
    'Nuevas esta semana': 'New this week',
    'Encajan con tu actividad': 'Match your activity',
    'Pulsa para filtrar': 'Press to filter',
    'Filtrando · pulsa para quitar': 'Filtering · press to clear',
    'Todas': 'All',
    'Mi comunidad': 'My region',
    'Estatales': 'National',
    'Nuevas': 'New',
    'Encajan conmigo': 'Match me',
    'Estatal': 'National',
    'Nueva': 'New',
    'Encaja con tu actividad': 'Matches your activity',
    'Ver convocatoria oficial': 'See official call',
    '✦ ¿Me encaja? Pregunta a la IA': '✦ Does it suit me? Ask the AI',
    'Buscando las convocatorias más recientes…': 'Looking for the latest calls…',
    'Respuesta orientativa. Se recomienda, antes de implementarla, tener una reunión con la asesora Marleny Gómez.': 'Guidance only. Before acting on it, we recommend a meeting with your advisor Marleny Gómez.',
    'Tu asesora es la responsable de tus datos. Se guardan cifrados en servidores de la Unión Europea, cada acceso queda registrado y solo pueden verlos tú y ella. La IA del portal (de Cloudflare) recibe únicamente tus cifras revisadas, nunca tu nombre, NIF, dirección ni teléfono, y no guarda ni usa tus preguntas para entrenarse.': 'Your advisor is the controller of your data. It is stored encrypted on servers in the European Union, every access is logged and only you and she can see it. The portal’s AI (by Cloudflare) receives only your reviewed figures, never your name, tax ID, address or phone number, and does not keep your questions or use them for training.',
  };

  const norm = (s) => String(s).replace(/\s+/g, ' ').trim();
  const MAPA = new Map(Object.entries(D).map(([k, v]) => [norm(k), v]));

  const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const CORTOS = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
  const SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const DIAS = { lunes: 'Monday', martes: 'Tuesday', 'miércoles': 'Wednesday', jueves: 'Thursday', viernes: 'Friday', 'sábado': 'Saturday', domingo: 'Sunday' };
  const mes = (m) => { const i = MESES.indexOf(String(m).toLowerCase()); return i < 0 ? m : MONTHS[i]; };
  const meses = (lista) => lista.split(', ').map(mes).join(', ');
  const ORD = { '1.er': '1st', '2.º': '2nd', '3.er': '3rd', '4.º': '4th' };
  const VEREDICTO = { bien: 'good', 'a vigilar': 'watch', 'a mejorar': 'to improve' };

  /** Números en formato español → inglés: «1.250,50 €» → «€1,250.50»; «7,8 %» → «7.8%». */
  function num(s) {
    return String(s)
      .replace(/\d{1,3}(?:\.\d{3})+(?:,\d+)?|\d+,\d+/g, (m) => m.replace(/[.,]/g, (c) => (c === '.' ? ',' : '.')))
      .replace(/([+\-−]?)(\d[\d,]*(?:\.\d+)?)\s?€/g, '$1€$2')
      .replace(/(\d)\s%/g, '$1%')
      .replace(/(\d) mil\b/g, '$1k')
      .replace(/\b(\d+) días\b/g, '$1 days')
      .replace(/\b1 days\b/g, '1 day')
      .replace(/\b(\d+(?:\.\d+)?) puntos\b/g, '$1 points');
  }
  const minus = (s) => s.charAt(0).toLowerCase() + s.slice(1);
  const mayus = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  /** Traduce un trozo; si no se sabe, deja los números en formato inglés. */
  const t = (s) => { const r = tr(s); return r == null ? num(s) : r; };
  const sufijo = (x) => (!x ? '' : /medio entre/.test(x) ? ' (average balance between the two balance sheets)' : ' (closing balance; with the previous balance sheet the average is used)');
  const periodo = (p) => String(p).replace(/^([1-4])T$/, 'Q$1').replace(/^0A$/, 'annual');

  const PATRONES = [
    [/^(Buenos días|Buenas tardes|Buenas noches)(?:, (.+))?$/, (m) => ({ 'Buenos días': 'Good morning', 'Buenas tardes': 'Good afternoon', 'Buenas noches': 'Good evening' })[m[1]] + (m[2] ? ', ' + m[2] : '')],
    [/^(lunes|martes|miércoles|jueves|viernes|sábado|domingo), (\d{1,2}) de (\w+)$/, (m) => `${DIAS[m[1]]}, ${m[2]} ${mes(m[3])}`],
    [/^([▲▼]) (.+) frente a (.+)$/, (m) => `${m[1]} ${num(m[2])} vs ${m[3]}`],
    [/^Vence el (.+)$/, (m) => `Due on ${m[1]}`],
    [/^en (\d+) días?$/, (m) => `in ${m[1]} day${m[1] === '1' ? '' : 's'}`],
    [/^hace (\d+) días?$/, (m) => `${m[1]} day${m[1] === '1' ? '' : 's'} ago`],
    [/^(Caduca|Caducó) el (.+?)\. Renuévalo para poder presentar impuestos\.$/, (m) => `${m[1] === 'Caduca' ? 'Expires' : 'Expired'} on ${m[2]}. Renew it so you can file taxes.`],
    [/^Tus números del periodo (.+)$/, (m) => `Your figures for ${m[1]}`],
    [/^Comparamos con el periodo (.+)\.$/, (m) => `Compared with ${m[1]}.`],
    [/^Antes: (.+?)(?: \((.+)\))?$/, (m) => `Before: ${num(m[1])}${m[2] ? ' (' + num(m[2]) + ')' : ''}`],
    [/^Lo recomendable: (.+?)\. (El tuyo|Tu punto de equilibrio): (.+) → (bien|a vigilar|a mejorar)\.$/, (m) => {
      const ref = tr(mayus(m[1]) + '.');
      return `Recommended: ${ref ? minus(ref).replace(/\.$/, '') : num(m[1])}. ${m[2] === 'El tuyo' ? 'Yours' : 'Your break-even point'}: ${num(m[3])} → ${VEREDICTO[m[4]]}.`;
    }],
    [/^No hay un rango general: depende del sector\. Compáralo con tus periodos anteriores\. El tuyo: (.+)\.$/, (m) => `There is no general benchmark: it depends on the sector. Compare it with your previous periods. Yours: ${num(m[1])}.`],
    [/^(.+?) (El tuyo|Tu punto de equilibrio): (.+)\.$/, (m) => { const a = tr(m[1]); return a ? `${a} ${m[2] === 'El tuyo' ? 'Yours' : 'Your break-even point'}: ${num(m[3])}.` : null; }],
    // Resúmenes del diagnóstico
    [/^Tu negocio tiene (.+?) en bienes y derechos: (.+?) duraderos \(inmovilizado\) y (.+?) a corto plazo \(almacén, clientes y bancos\)\.$/, (m) => `Your business has ${num(m[1])} in assets: ${num(m[2])} long-term (fixed assets) and ${num(m[3])} short-term (stock, customers and bank).`],
    [/^Se financia en un (.+?) con dinero propio, un (.+?) con deuda a largo plazo y un (.+?) con deuda a corto plazo\.$/, (m) => `It is financed ${num(m[1])} with own funds, ${num(m[2])} with long-term debt and ${num(m[3])} with short-term debt.`],
    [/^De cada 100 € que vendes, (.+?) se van en compras y materiales, (.+?) en personal y (.+?) en otros gastos \(alquileres, suministros, servicios…\)\.$/, (m) => `Out of every €100 you sell, ${num(m[1])} goes on purchases and materials, ${num(m[2])} on staff and ${num(m[3])} on other expenses (rent, utilities, services…).`],
    [/^Al final te quedan (.+?) de beneficio por cada 100 € vendidos \((.+?) en total\)\.$/, (m) => `In the end you keep ${num(m[1])} of profit for every €100 sold (${num(m[2])} in total).`],
    [/^Al final pierdes (.+?) por cada 100 € vendidos \((.+?) en total\)\.$/, (m) => `In the end you lose ${num(m[1])} for every €100 sold (${num(m[2])} in total).`],
    [/^El patrimonio neto \((.+?)\) es inferior a la mitad del capital social \((.+?)\)\./, () => null],
    // Ventas y gastos
    [/^Cuida y potencia «(.+)»$/, (m) => `Look after and boost “${m[1]}”`],
    [/^Es lo que más vendes \((.+?) de tus ventas\)\. Ofrécelo/, (m) => `It is your best seller (${num(m[1])} of your sales). Offer it to existing customers who do not have it yet, consider a moderate price rise if you have not had one for a while, and ask current users for reviews.`],
    [/^«(.+)» supone el (.+?) de tus ventas\. Si esa línea flojea/, (m) => `“${m[1]}” makes up ${num(m[2])} of your sales. If that line weakens, the whole business feels it: develop a second product or service.`],
    [/^«(.+)» está creciendo$/, (m) => `“${m[1]}” is growing`],
    [/^Ha subido un (.+?) frente al periodo anterior\. Dale más visibilidad/, (m) => `It is up ${num(m[1])} on the previous period. Give it more visibility: that is where the market is responding.`],
    [/^«(.+)» baja$/, (m) => `“${m[1]}” is falling`],
    [/^Ha caído un (.+?)\. Pregunta a tus clientes/, (m) => `It has fallen ${num(m[1])}. Ask your customers why, review price and competition, and decide whether to relaunch or drop it.`],
    [/^El más rentable: «(.+)»$/, (m) => `The most profitable: “${m[1]}”`],
    [/^Deja un margen del (.+?), frente al (.+?) de «(.+)»\. Orienta/, (m) => `It leaves a ${num(m[1])} margin, against ${num(m[2])} for “${m[3]}”. Steer sales towards the most profitable and review the price of the least profitable.`],
    [/^Supone el (.+?) de tus ventas( y ha ganado peso frente al periodo anterior)?\.$/, (m) => `It accounts for ${num(m[1])} of your sales${m[2] ? ' and has gained weight on the previous period' : ''}.`],
    [/^Pasa a suponer el (.+?) de tus ventas\. Comprueba si el aumento está justificado\.$/, (m) => `It now accounts for ${num(m[1])} of your sales. Check whether the increase is justified.`],
    [/^(.+) sube$/, (m) => { const a = tr(m[1]); return a ? `${a} is rising` : null; }],
    [/^Total vendido: (.+?)\.(.*)$/, (m) => `Total sold: ${num(m[1])}.${m[2] ? ' ' + t(m[2].trim()) : ''}`],
    [/^Total de gastos: (.+?) \(sin el impuesto sobre beneficios\)\.$/, (m) => `Total expenses: ${num(m[1])} (before corporate/income tax).`],
    [/^([\d.,\s%+−-]+) de las ventas$/, (m) => `${num(m[1])} of sales`],
    [/^margen ([\d.,\s%+−-]+)$/, (m) => `margin ${num(m[1])}`],
    [/^([+\-−]?[\d.,]+) mil$/, (m) => `${num(m[1])}k`],
    [/^(\d+) días$/, (m) => `${m[1]} day${m[1] === '1' ? '' : 's'}`],
    // Resumen de «Mis números»
    [/^Del (\d{1,2}) de (\w+) de (\d{4}) al (\d{1,2}) de (\w+) de (\d{4}) vendiste$/, (m) => `From ${m[1]} ${mes(m[2])} ${m[3]} to ${m[4]} ${mes(m[5])} ${m[6]} you sold`],
    [/^y (ganaste|perdiste)$/, (m) => (m[1] === 'ganaste' ? 'and made a profit of' : 'and made a loss of')],
    [/^\. Al cierre tenías$/, () => '. At the close you had'],
    [/^en caja y bancos\.$/, () => 'in cash and bank.'],
    // Fórmulas con saldo medio o anualizadas
    [/^Clientes(.*?) ÷ \(Cifra de negocios × (\S+)\) × días$/, (m) => `Customers${sufijo(m[1])} ÷ (Revenue × ${num(m[2])}) × days`],
    [/^Proveedores y acreedores(.*?) ÷ \(\(Aprovisionamientos \+ Otros gastos de explotación\) × (\S+)\) × días$/, (m) => `Suppliers and creditors${sufijo(m[1])} ÷ ((Purchases + Other operating expenses) × ${num(m[2])}) × days`],
    [/^(.+?)( \(saldo medio entre los dos balances\)| \(saldo final; con el balance anterior se usa el saldo medio\))(.*)$/, (m) => { const a = tr(m[1]); const b = m[3] ? tr(m[3].trim()) ?? tr(m[3]) : ''; return a != null && b != null ? `${a}${sufijo(m[2])}${b && m[3] ? ' ' + b : ''}` : null; }],
    [/^(.+?) × 365 ÷ días del periodo$/, (m) => { const a = tr(m[1]); return a != null ? `${a} × 365 ÷ days in the period` : null; }],
    // Ingresos por tipo (libro mayor)
    [/^(.+?)\. «Ventas» es solo el grupo 70/, (m) => `${m[1].split(' · ').map((x) => { const k = x.match(/^(.+?) ([+\-−]?[\d.]+(?:,\d+)? €)$/); return k ? `${tr(k[1]) ?? k[1]} ${num(k[2])}` : num(x); }).join(' · ')}. “Sales” is account group 70 only (net of returns and discounts); the rest of group 7 is under “Other income”.`],
    // Libro mayor
    [/^Tu mejor mes de ventas fue (\S+) \((.+?)\) y el más flojo (\S+) \((.+?)\)\. La media es de (.+?) al mes\.$/, (m) => `Your best sales month was ${mes(m[1])} (${num(m[2])}) and the weakest ${mes(m[3])} (${num(m[4])}). The average is ${num(m[5])} a month.`],
    [/^Meses claramente por debajo de la media: (.+?)\. Conviene/, (m) => `Months clearly below average: ${meses(m[1])}. It is worth preparing a campaign or an offer before those dates, and keeping cash from the strong months.`],
    [/^En (un mes|\d+ meses) los gastos superaron a los ingresos \((.+?)\)\./, (m) => `In ${m[1] === 'un mes' ? 'one month' : m[1].replace('meses', 'months')} expenses exceeded income (${meses(m[2])}). Some expenses are booked in one go (depreciation, annual insurance, bonus payments), so look at the whole year before worrying.`],
    [/^Comparando los mismos meses, vendes un (.+?) (más|menos) que en (\d{4})\.$/, (m) => `Comparing the same months, you are selling ${num(m[1])} ${m[2] === 'más' ? 'more' : 'less'} than in ${m[3]}.`],
    [/^(Ventas|Gastos) por mes · (\d{4})$/, (m) => `${m[1] === 'Ventas' ? 'Sales' : 'Expenses'} by month · ${m[2]}`],
    [/^Ventas (\d{4})$/, (m) => `Sales ${m[1]}`],
    [/^(enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre)(?:: (.+))?$/, (m) => mes(m[1]) + (m[2] ? ': ' + num(m[2]) : '')],
    [/^(Ene|Feb|Mar|Abr|May|Jun|Jul|Ago|Sep|Oct|Nov|Dic)$/, (m) => SHORT[CORTOS.indexOf(m[1])]],
    // Gráficos y ayudas al pasar el ratón
    [/^Resultado de cada mes · (\d{4})$/, (m) => `Result for each month · ${m[1]}`],
    [/^media (.+)$/, (m) => `average ${num(m[1])}`],
    [/^([\d.,]+) mil €$/, (m) => `€${num(m[1])}k`],
    [/^(enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre) (\d{4})$/, (m) => `${mes(m[1])} ${m[2]}`],
    [/^Ingresos (.+?) · gastos (.+)$/, (m) => `Income ${num(m[1])} · expenses ${num(m[2])}`],
    [/^([+−-].+?) frente a la media del año \((.+)\)$/, (m) => `${num(m[1])} vs the year's average (${num(m[2])})`],
    [/^([\d.,]+ %) del total del año$/, (m) => `${num(m[1])} of the year's total`],
    [/^Mismo mes de (\d{4}): (.+?) \((.+)\)$/, (m) => `Same month in ${m[1]}: ${num(m[2])} (${num(m[3])})`],
    [/^([\d.,]+ %) de tus (ventas|gastos)$/, (m) => `${num(m[1])} of your ${m[2] === 'ventas' ? 'sales' : 'expenses'}`],
    [/^([\d.,]+ %) (del total|de lo que has pagado)$/, (m) => `${num(m[1])} ${m[2] === 'del total' ? 'of the total' : 'of what you paid'}`],
    [/^([+−-]?[\d.,]+ %) frente al periodo anterior$/, (m) => `${num(m[1])} vs the previous period`],
    [/^(\d+) de (\d+) indicadores$/, (m) => `${m[1]} of ${m[2]} indicators`],
    [/^(.+?) en el periodo$/, (m) => `${num(m[1])} in the period`],
    [/^Incluye: (.+)$/, (m) => `Includes: ${m[1]}`],
    [/^Devuelto (.+)$/, (m) => `Refunded ${num(m[1])}`],
    // Impuestos
    [/^(1\.er|2\.º|3\.er|4\.º) trimestre (\d{4})$/, (m) => `${ORD[m[1]]} quarter ${m[2]}`],
    [/^Declaraciones anuales (\d{4})$/, (m) => `Annual returns ${m[1]}`],
    [/^Otros documentos del año (\d{4})$/, (m) => `Other documents for ${m[1]}`],
    [/^Tus impuestos de (\d{4})$/, (m) => `Your taxes for ${m[1]}`],
    [/^presentada el (.+)$/, (m) => `filed on ${m[1]}`],
    [/^(?:Modelo|modelo) (\w+)$/, (m) => `Form ${m[1]}`],
    [/^([1-4])T (\d{4})$/, (m) => `Q${m[1]} ${m[2]}`],
    [/^([1-4])T$/, (m) => `Q${m[1]}`],
    [/^([1-4])T \(trimestre\)$/, (m) => `Q${m[1]} (quarter)`],
    [/^([1-3])P \(pago fraccionado\)$/, (m) => `${m[1]}P (instalment)`],
    [/^Mes (\d{2})$/, (m) => `Month ${m[1]}`],
    [/^(\w{3}) · (.+)$/, (m) => { const a = tr(m[2]); return a && /^\d{3}$/.test(m[1]) ? `${m[1]} · ${a}` : null; }],
    [/^(A ingresar|A devolver|A compensar|Ingresado|devuelto|a compensar) (.+)$/, (m) => `${({ 'A ingresar': 'To pay', 'A devolver': 'Refund due', 'A compensar': 'To carry forward', Ingresado: 'Paid', devuelto: 'refunded', 'a compensar': 'to carry forward' })[m[1]]} ${num(m[2])}`],
    [/^antes del (.+)$/, (m) => `before ${m[1]}`],
    [/^\. (Comparando solo las declaraciones que hay en los dos años, son|Son) (.+?) (más|menos) que en (\d{4})\.(.*)$/, (m) => `. ${m[1] === 'Son' ? 'That is' : 'Comparing only the returns available for both years, that is'} ${num(m[2])} ${m[3] === 'más' ? 'more' : 'less'} than in ${m[4]}.${m[5] ? ' ' + t(m[5].trim()) : ''}`],
    [/^netos \(lo ingresado menos lo devuelto\)(.*)$/, (m) => `net (paid minus refunded)${m[1] ? tr(m[1]) ?? num(m[1]) : ''}`],
    [/^Además ingresaste (.+?) de retenciones por cuenta de otros/, (m) => `You also paid ${num(m[1])} of tax withheld on behalf of others (employees, professionals or your landlord): it is not a cost to you, it is money you advance for them.`],
    [/^En el 4T de (\d{4}) dejaste (.+?) a compensar\.$/, (m) => `In Q4 ${m[1]} you left ${num(m[2])} to carry forward.`],
    [/^Tienes (\d+) declaraciones de IVA con saldo a compensar\.$/, (m) => `You have ${m[1]} VAT returns with a balance to carry forward.`],
    [/^En (\d{4}) pagaste (.+?) en el 130 y la Renta te devolvió (.+?)\.$/, (m) => `In ${m[1]} you paid ${num(m[2])} on form 130 and your income tax return refunded ${num(m[3])}.`],
    [/^En la Renta de (\d{4}) te salió a pagar (.+?)\.$/, (m) => `Your ${m[1]} income tax return came out at ${num(m[2])} to pay.`],
    [/^En el Impuesto sobre Sociedades de (\d{4}) salió a pagar (.+?)\.$/, (m) => `The ${m[1]} corporate tax return came out at ${num(m[2])} to pay.`],
    [/^En (\d{4}) pagó (.+?) en el 202 y el Impuesto sobre Sociedades le devolvió (.+?)\.$/, (m) => `In ${m[1]} the company paid ${num(m[2])} on form 202 and the corporate tax return refunded ${num(m[3])}.`],
    [/^En (\d{4}) pagaste (.+?) netos frente a (.+?) en (\d{4}) \((.+?) más\)(.*)$/, (m) => `In ${m[1]} you paid ${num(m[2])} net against ${num(m[3])} in ${m[4]} (${num(m[5])} more)${m[6] ? t(m[6]) : ''}`],
    [/^Por ejemplo: tu cuota de autónomo/, () => 'For example: your self-employed contribution, health insurance (with a limit), part of your home utilities if you work there (30% of the share used for the business) and, under simplified direct assessment, the percentage for hard-to-justify expenses. Keep invoices in your name.'],
    [/^Ahorro estimado: (.+)$/, (m) => `Estimated saving: ${num(m[1])}`],
    [/^Plazo: (.+)$/, (m) => `Deadline: ${t(m[1])}`],
    [/^Ya está guardado el modelo (\w+) del (\w+) (\d{4})\.$/, (m) => `Form ${m[1]} for ${periodo(m[2])} ${m[3]} is already saved.`],
    [/^¿Borrar el modelo (\w+) (\w+) (\d{4}) que subiste\?$/, (m) => `Delete form ${m[1]} ${periodo(m[2])} ${m[3]} that you uploaded?`],
    [/^Analiza mis impuestos de (\d{4}):/, (m) => `Analyse my taxes for ${m[1]}: what I paid for each, anything that stands out, and which strategies I could discuss with my advisor to pay less.`],
    // 036
    [/^(Alta|Baja) de actividad \(epígrafe (.+)\)$/, (m) => `${m[1] === 'Alta' ? 'Activity registration' : 'Activity deregistration'} (IAE heading ${m[2]})`],
    [/^(Alta|Baja) en el modelo (\d{3})$/, (m) => `${m[1] === 'Alta' ? 'Registration for' : 'Deregistration from'} form ${m[2]}`],
    [/^(Alta|Baja) de la actividad «(.+)» \(epígrafe IAE (.+?)(?:, actividad (empresarial|profesional|artística))?\)(?: con fecha (.+?)| desde el (.+?))?\.$/, (m) => `${m[1] === 'Alta' ? 'Registration' : 'Deregistration'} of the activity “${m[2]}” (IAE heading ${m[3]}${m[4] ? ', ' + ({ empresarial: 'business', profesional: 'professional', 'artística': 'artistic' })[m[4]] + ' activity' : ''})${m[5] ? ' dated ' + m[5] : m[6] ? ' from ' + m[6] : ''}.`],
    [/^(Alta|Baja) en retenciones (a|de) (.+?) \(modelo (\d{3})\)(?: con fecha (.+?)| desde el (.+?))?\.$/, (m) => `${m[1] === 'Alta' ? 'Registration for' : 'Deregistration from'} withholding (${m[3]}) (form ${m[4]})${m[5] ? ' dated ' + m[5] : m[6] ? ' from ' + m[6] : ''}.`],
    // Documentos y avisos
    [/^Estos archivos superan 20 MB: (.+)\.$/, (m) => `These files are larger than 20 MB: ${m[1]}.`],
    [/^(\d+) documentos guardados/, (m) => `${m[1]} documents saved. Your advisor can see them too.`],
    [/^Documento guardado/, () => 'Document saved. Your advisor can see it too.'],
    [/^Te quedan (\d+) preguntas (hoy|este mes)\.$/, (m) => `You have ${m[1]} questions left ${m[2] === 'hoy' ? 'today' : 'this month'}.`],
    [/^No se pudo usar el enlace: (.+)$/, (m) => `The link could not be used: ${m[1]}`],
    // Escala de los indicadores y marcador de cada bloque (4.ª vuelta del diseño)
    [/^Zona ámbar: de (.+) a (.+)$/, (m) => `Amber zone: ${num(m[1])} to ${num(m[2])}`],
    [/^Zona (verde|roja): (hasta|desde|menos de|más de) (.+)$/, (m) => `${m[1] === 'verde' ? 'Green' : 'Red'} zone: ${({ hasta: 'up to', desde: 'from', 'menos de': 'below', 'más de': 'above' })[m[2]]} ${num(m[3])}`],
    // Subvenciones
    [/^Revisado (.+)$/, (m) => `Checked ${m[1]}`],
    [/^De (Andalucía|Aragón|Canarias|Cantabria|Castilla y León|Castilla-La Mancha|Cataluña|Ceuta|Comunidad de Madrid|Comunidad Foral de Navarra|Comunitat Valenciana|Extremadura|Galicia|Illes Balears|La Rioja|Melilla|País Vasco|Principado de Asturias|Región de Murcia)$/, (m) => `From ${m[1]}`],
    [/^Convoca: (.+?) · Publicada el (.+?) · Fuente: Base de Datos Nacional de Subvenciones$/, (m) => `Issued by: ${m[1]} · Published on ${m[2]} · Source: National Grants Database (BDNS)`],
    [/^(Van bien|A vigilar|A mejorar): (\d+) de (\d+)$/, (m) => `${({ 'Van bien': 'On track', 'A vigilar': 'To watch', 'A mejorar': 'To improve' })[m[1]]}: ${m[2]} of ${m[3]}`]
  ];

  const tieneLetras = (s) => /[A-Za-zÁÉÍÓÚáéíóúÑñ]{2,}/.test(s);

  /** Traduce un texto del portal. null si no lo conoce. */
  function tr(texto) {
    const s = norm(texto);
    if (!s) return null;
    if (MAPA.has(s)) return MAPA.get(s);
    // Sin el punto o los dos puntos del final («EBITDA.», «Requisitos:»)
    const fin = s.match(/^(.+?)([.:])$/);
    if (fin && MAPA.has(fin[1])) return MAPA.get(fin[1]) + fin[2];
    if (fin && MAPA.has(fin[1] + '.')) return MAPA.get(fin[1] + '.').replace(/\.$/, '') + fin[2];
    // Empieza en minúscula («a partir del 5 %.»)
    if (/^[a-záéíóú]/.test(s) && MAPA.has(mayus(s))) return minus(MAPA.get(mayus(s)));
    for (const [re, fn] of PATRONES) {
      const m = s.match(re);
      if (m) { const r = fn(m); if (r != null) return r; }
    }
    // Patrón sin el punto final («"Docencia" está creciendo.»)
    if (fin) for (const [re, fn] of PATRONES) {
      const m = fin[1].match(re);
      if (m) { const r = fn(m); if (r != null) return r.replace(/[.:]$/, '') + fin[2]; }
    }
    // «· algo»
    if (/^· /.test(s)) { const r = tr(s.slice(2)); return r == null ? (tieneLetras(s) ? null : num(s)) : '· ' + r; }
    // Partes separadas por « · »
    if (s.includes(' · ')) {
      const partes = s.split(' · ');
      const res = partes.map((p) => tr(p));
      if (res.some((x) => x != null)) return partes.map((p, i) => res[i] ?? num(p)).join(' · ');
    }
    // «Etiqueta: valor»
    const dos = s.match(/^([^:]{2,80}): (.+)$/);
    if (dos && MAPA.has(dos[1])) return `${MAPA.get(dos[1])}: ${t(dos[2])}`;
    if (dos && !tieneLetras(dos[2].replace(/€|días/g, ''))) return `${dos[1]}: ${num(dos[2])}`;
    // Varias frases conocidas seguidas
    const frases = s.split(/(?<=[.!?])\s+(?=[¿«A-ZÁÉÍÓÚÑ])/);
    if (frases.length > 1) {
      const res = frases.map((f) => tr(f));
      if (res.every((x) => x != null)) return res.join(' ');
    }
    // Solo números y símbolos
    if (!tieneLetras(s)) { const r = num(s); return r !== s ? r : null; }
    return null;
  }

  /** Añade textos y patrones (el CRM usa esto para su parte del diccionario). */
  function agregar(dic, patrones) {
    for (const [k, v] of Object.entries(dic || {})) MAPA.set(norm(k), v);
    if (patrones) PATRONES.push(...patrones);
  }

  // ---------------------------------------------------------------------------
  // Aplicar al documento
  // ---------------------------------------------------------------------------
  const CLAVE = 'ncc-idioma';
  const ATRIBUTOS = ['placeholder', 'aria-label', 'title', 'alt'];
  let actual = 'es';
  const original = new WeakMap();     // nodo de texto → texto en español
  const puesto = new WeakMap();       // nodo de texto → lo que puso este módulo
  const attrOrig = new WeakMap();     // elemento → { atributo: español }
  let observador = null;
  let tituloEs = null;

  const saltar = (el) => !el || /^(SCRIPT|STYLE|TEXTAREA)$/.test(el.tagName) || el.closest('[data-sin-traducir],[data-auto],[data-en]');

  function traducirNodo(n) {
    if (saltar(n.parentElement)) return;
    if (!original.has(n) || n.nodeValue !== puesto.get(n)) original.set(n, n.nodeValue);
    const es = original.get(n);
    let nuevo = es;
    if (actual === 'en') {
      const r = tr(es);
      if (r != null) nuevo = (es.match(/^\s*/)[0]) + r + (es.match(/\s*$/)[0]);
    }
    puesto.set(n, nuevo);
    if (n.nodeValue !== nuevo) n.nodeValue = nuevo;
  }
  function traducirAtributos(el) {
    if (!el || el.closest('[data-sin-traducir]')) return;
    let o = attrOrig.get(el);
    for (const a of ATRIBUTOS) {
      if (!el.hasAttribute(a)) continue;
      if (!o) { o = {}; attrOrig.set(el, o); }
      const v = el.getAttribute(a);
      if (!(a in o) || (v !== o[a] && v !== o['_' + a])) o[a] = v;
      const nuevo = actual === 'en' ? (tr(o[a]) ?? o[a]) : o[a];
      o['_' + a] = nuevo;
      if (v !== nuevo) el.setAttribute(a, nuevo);
    }
  }
  // Párrafos con negritas o enlaces: el HTML inglés va en data-en (lo escribe la propia web)
  const htmlEs = new WeakMap();
  function bloqueEn(el) {
    if (!htmlEs.has(el)) htmlEs.set(el, el.innerHTML);
    const nuevo = actual === 'en' ? el.getAttribute('data-en') : htmlEs.get(el);
    if (el.innerHTML !== nuevo) el.innerHTML = nuevo;
  }

  function recorrer(raiz) {
    if (!raiz) return;
    if (raiz.nodeType === 3) return traducirNodo(raiz);
    if (raiz.nodeType !== 1) return;
    if (raiz.hasAttribute('data-en')) bloqueEn(raiz);
    raiz.querySelectorAll('[data-en]').forEach(bloqueEn);
    raiz.querySelectorAll('[data-auto]').forEach(pedirAuto);
    if (raiz.hasAttribute('data-auto')) pedirAuto(raiz);
    traducirAtributos(raiz);
    const w = document.createTreeWalker(raiz, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
    while (w.nextNode()) {
      const n = w.currentNode;
      if (n.nodeType === 3) traducirNodo(n); else traducirAtributos(n);
    }
  }


  // ---------------------------------------------------------------------------
  // Traducción automática del contenido que cambia (data-auto)
  // ---------------------------------------------------------------------------
  const CLAVE_CACHE = 'ncc-trad-v1';
  const autoEs = new WeakMap();      // elemento → texto original en español
  let cacheLocal = null;
  let pendientes = new Map();        // texto → [elementos]
  let temporizador = null;
  let fallos = 0;

  function leerCache() {
    if (cacheLocal) return cacheLocal;
    try { cacheLocal = JSON.parse(localStorage.getItem(CLAVE_CACHE) || '{}'); } catch (e) { cacheLocal = {}; }
    return cacheLocal;
  }
  function guardarCache() {
    try {
      const claves = Object.keys(cacheLocal);
      if (claves.length > 600) claves.slice(0, claves.length - 600).forEach((k) => delete cacheLocal[k]);
      localStorage.setItem(CLAVE_CACHE, JSON.stringify(cacheLocal));
    } catch (e) { /* almacenamiento lleno o privado */ }
  }
  function ponerAuto(el, en) {
    el.textContent = en;
    el.classList.add('traducido-auto');
    el.setAttribute('lang', 'en');
    const caja = el.closest('[data-auto-caja]');
    const marca = caja || el;
    const yaEsta = caja ? caja.querySelector(':scope > .aviso-auto') : (el.nextElementSibling && el.nextElementSibling.classList.contains('aviso-auto'));
    if (!yaEsta) {
      const a = document.createElement('span');
      a.className = 'aviso-auto' + (caja ? '' : ' mini');
      a.setAttribute('data-sin-traducir', '');
      a.title = 'Translated automatically from Spanish by AI. The Spanish original is the official text.';
      a.innerHTML = caja ? '<i aria-hidden="true">✦</i> Automatic translation' : '<i aria-hidden="true">✦</i> AI';
      if (caja) caja.appendChild(a); else marca.after(a);
    }
  }
  function quitarAuto(el) {
    if (!autoEs.has(el)) return;
    if (el.textContent !== autoEs.get(el)) el.textContent = autoEs.get(el);
    el.classList.remove('traducido-auto');
    el.removeAttribute('lang');
    const caja = el.closest('[data-auto-caja]');
    const a = caja ? caja.querySelector(':scope > .aviso-auto') : (el.nextElementSibling && el.nextElementSibling.classList.contains('aviso-auto') ? el.nextElementSibling : null);
    if (a) a.remove();
  }
  function pedirAuto(el) {
    if (actual !== 'en') return quitarAuto(el);
    if (!autoEs.has(el) || (el.textContent !== autoEs.get(el) && !el.classList.contains('traducido-auto'))) autoEs.set(el, el.textContent);
    const es = norm(autoEs.get(el));
    if (!es || !tieneLetras(es)) return;
    const fijo = tr(es);
    if (fijo != null) { el.textContent = fijo; return; }
    const c = leerCache()[es];
    if (c) return ponerAuto(el, c);
    if (!pendientes.has(es)) pendientes.set(es, []);
    pendientes.get(es).push(el);
    el.classList.add('traduciendo');
    clearTimeout(temporizador);
    temporizador = setTimeout(enviarPendientes, 120);
  }
  async function enviarPendientes() {
    const lote = pendientes;
    pendientes = new Map();
    const textos = [...lote.keys()];
    if (!textos.length) return;
    const quitarEspera = () => lote.forEach((els) => els.forEach((e) => e.classList.remove('traduciendo')));
    if (fallos >= 3 || typeof fetch !== 'function') return quitarEspera();
    for (let i = 0; i < textos.length; i += 25) {
      const parte = textos.slice(i, i + 25);
      try {
        const r = await fetch('/api/traducir', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', 'X-NCC': '1', ...(await cabeceraSesion()) }, body: JSON.stringify({ textos: parte, a: 'en' }) });
        const j = await r.json().catch(() => ({}));
        if (!r.ok) { fallos++; continue; }
        const cache = leerCache();
        (j.traducciones || []).forEach((en, k) => {
          if (!en) return;
          cache[parte[k]] = en;
          if (actual === 'en') (lote.get(parte[k]) || []).forEach((el) => { if (el.isConnected) ponerAuto(el, en); });
        });
        guardarCache();
      } catch (e) { fallos++; }
    }
    quitarEspera();
  }
  // Mientras haya clientes en Supabase, el portal manda su sesión; en Cloudflare va en la cookie.
  let pedirToken = null;
  async function cabeceraSesion() {
    try { const t = pedirToken && await pedirToken(); return t ? { Authorization: 'Bearer ' + t } : {}; } catch (e) { return {}; }
  }
  function usarSesion(fn) { pedirToken = typeof fn === 'function' ? fn : null; }

  const GLOBO = '<svg class="globo" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.6 2.8 3.9 5.8 3.9 9s-1.3 6.2-3.9 9c-2.6-2.8-3.9-5.8-3.9-9s1.3-6.2 3.9-9z"/></svg>';
  function pintarBotones() {
    document.querySelectorAll('[data-idioma]').forEach((b) => {
      if (!b.querySelector('.idioma-op')) b.innerHTML = `${GLOBO}<span class="idioma-op" data-l="es">ES</span><span class="idioma-op" data-l="en">EN</span>`;
      b.querySelectorAll('.idioma-op').forEach((o) => o.classList.toggle('activo', o.dataset.l === actual));
      b.setAttribute('aria-label', actual === 'en' ? 'Ver en español' : 'View in English');
      b.setAttribute('aria-pressed', actual === 'en' ? 'true' : 'false');
      b.title = b.getAttribute('aria-label');
    });
  }

  function aplicar(idioma) {
    actual = idioma === 'en' ? 'en' : 'es';
    try { localStorage.setItem(CLAVE, actual); } catch (e) { /* navegación privada */ }
    document.documentElement.lang = actual;
    if (tituloEs == null) tituloEs = document.title;
    document.title = actual === 'en' ? (tr(tituloEs) ?? tituloEs) : tituloEs;
    if (observador) observador.disconnect();
    recorrer(document.body);
    pintarBotones();
    observar();
  }

  function observar() {
    if (!observador) {
      observador = new MutationObserver((cambios) => {
        observador.disconnect();
        for (const c of cambios) {
          if (c.type === 'characterData') { if (c.target.parentElement && c.target.parentElement.closest('[data-auto]')) continue; traducirNodo(c.target); }
          else if (c.type === 'attributes') traducirAtributos(c.target);
          else c.addedNodes.forEach(recorrer);
        }
        observar();
      });
    }
    observador.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATRIBUTOS });
  }

  function crearBoton() {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'btn-idioma';
    b.setAttribute('data-idioma', '');
    b.setAttribute('data-sin-traducir', '');
    b.addEventListener('click', () => aplicar(actual === 'en' ? 'es' : 'en'));
    return b;
  }

  function iniciar() {
    const barra = document.querySelector('.barra');
    if (barra && !barra.querySelector('[data-idioma]')) barra.appendChild(crearBoton());
    const caja = document.querySelector('#v-acceso .caja');
    if (caja && !caja.querySelector('[data-idioma]')) { const b = crearBoton(); b.classList.add('en-acceso'); caja.prepend(b); }
    // confirm() también en inglés
    const confirmar = window.confirm.bind(window);
    window.confirm = (m) => confirmar(actual === 'en' ? (tr(m) ?? m) : m);
    let pref = null;
    try { pref = new URLSearchParams(location.search).get('lang') || localStorage.getItem(CLAVE); } catch (e) { /* sin almacenamiento */ }
    // Portal, primera visita sin preferencia: si el navegador del cliente está en inglés, se abre en inglés
    if (!pref && /^\/portal/.test(location.pathname) && typeof navigator !== 'undefined' && /^en\b/i.test(navigator.language || '')) pref = 'en';
    aplicar(pref === 'en' ? 'en' : 'es');
  }

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar);
    else iniciar();
  }

  return { tr, num, aplicar, agregar, usarSesion, idioma: () => actual, DICCIONARIO: D };
});
