# Login con cuenta de Comillas: puesta en marcha

> **Estado (2 dic 2026):** bloqueado en el paso 1. El directorio de Microsoft de Comillas no deja a los alumnos registrar aplicaciones (entra.microsoft.com devuelve "You do not have access", error 401). En enero de 2027 se pedirá al STIC que registre la app o que dé acceso. Mientras tanto, el portal funciona con códigos (Analyst y Board).
>
> Lo que hay que pedir al STIC: una app registrada en el tenant de Comillas con redirect URI `https://hsjdzcidjbnzjeyroesl.supabase.co/auth/v1/callback`, los claims opcionales `email` y `xms_edov`, y su Application (client) ID más un client secret. Con eso se hacen los pasos 2 a 4, unos 10 minutos.

El código ya está en la web, pero desactivado (`COMILLAS_SSO_ENABLED = false` en `index.html`). Para que funcione hacen falta tres pasos en paneles web que solo puede hacer una persona: Microsoft, Supabase y una prueba. Son unos 20 minutos.

**Cómo funciona:** el botón "Sign in with your Comillas account" manda al usuario a Supabase. Supabase lo envía a Microsoft (tenant de Comillas `bcd2701c-aa9b-4d12-ba20-f3e3b83070c1`), y Microsoft redirige a `adfs.upcomillas.es`, la misma página de login que Moodle. Al volver, la web recibe un token con el correo del usuario:
- Cualquier `@comillas.edu` o `@alu.comillas.edu` entra como analista.
- Si el correo está en la tabla `board_members`, entra como Board y puede crear, editar y borrar sprints. Esto lo comprueba la base de datos, no la página.

**Nunca** pegues el client secret en el vault, en el chat ni en el repositorio. Solo va en Supabase.

---

## 1. Registrar la app en Microsoft (10 min)

1. Entra en https://entra.microsoft.com con tu cuenta de Comillas → **Applications → App registrations → New registration**.
   - Si te dice que no tienes permiso para registrar aplicaciones, usa tu **cuenta personal de Microsoft** (Outlook/Hotmail) en la misma web. Tiene su propio directorio gratuito y funciona igual (ver el tipo de cuenta en el punto 2).
2. Rellena:
   - **Name:** `Comillas PE&VC Club Portal`
   - **Supported account types:**
     - si la registras con la cuenta de Comillas: *Accounts in this organizational directory only*
     - si la registras con la cuenta personal: *Accounts in any organizational directory (Any Microsoft Entra ID tenant – Multitenant)*
   - **Redirect URI:** tipo **Web** → `https://hsjdzcidjbnzjeyroesl.supabase.co/auth/v1/callback`
3. **Register**. En la pantalla de la app, copia el **Application (client) ID**.
4. **Certificates & secrets → New client secret** → caducidad 24 meses → copia la columna **Value** (no la *Secret ID*). Solo se ve una vez.
5. **Token configuration → Add optional claim**:
   - Token type **ID**: marca `email` y `xms_edov`.
   - Token type **Access**: marca `xms_edov`.
   - Si pregunta por permisos de Microsoft Graph, acepta.

   Con esto Supabase puede comprobar que el correo está verificado.

## 2. Configurar Supabase (5 min)

Proyecto `pevc-platform` en https://supabase.com/dashboard:

1. **Authentication → Sign In / Providers → Azure** → Enable:
   - **Application (client) ID**: el del paso 1.3
   - **Secret Value**: el del paso 1.4
   - **Azure Tenant URL**: `https://login.microsoftonline.com/bcd2701c-aa9b-4d12-ba20-f3e3b83070c1`

     Esto limita el acceso a cuentas de Comillas. Nadie de fuera puede entrar.
2. **Authentication → URL Configuration**:
   - **Site URL:** `https://comillaspevcclub.es`
   - **Redirect URLs → Add URL:** `https://comillaspevcclub.es/**`
3. **Authentication → Sign In / Providers → Email** → **desactívalo**, para que nadie pueda crearse cuentas con correo y contraseña.

   No desactives "Allow new users to sign up": los usuarios de Comillas se crean solos la primera vez que entran.
4. **SQL Editor** → pega y ejecuta `supabase/001_lock_deal_sprints.sql`. Después, en el mismo editor, añade los correos del Board:
   ```sql
   insert into public.board_members (email) values
     ('tu.correo@alu.comillas.edu');
   ```

## 3. Probarlo (2 min)

Abre https://comillaspevcclub.es/analyst-portal/?sso=1 y pulsa **Sign in with your Comillas account**. Ese enlace es una previsualización: el resto de la gente sigue viendo el login con código. Puede pasar una de estas cosas:

- **Funciona:** vuelves al portal y arriba a la derecha aparece tu correo. Si estás en `board_members`, también sale el botón **New Deal Sprint**. → Avisa a Claude para poner `COMILLAS_SSO_ENABLED = true` y publicar.
- **Microsoft muestra "Permissions requested":** acepta. Es normal la primera vez.
- **Microsoft muestra "Need admin approval" / "Se necesita aprobación del administrador":** la universidad no deja que los alumnos aprueben apps externas. Hay dos opciones:
  - pedir a la TIC de Comillas que la apruebe (solo pide nombre y correo, permisos mínimos);
  - usar el plan B: código de un solo uso enviado al correo de Comillas, que no depende de la TIC.

## 4. Después (cuando todos entren con Comillas)

1. Quitar el login con código de `index.html` (`ANALYST_CODE_HASHES`, el formulario y el enlace "Use an access code instead").
2. Ejecutar `supabase/002_require_comillas_for_reading.sql`. A partir de ahí, el catálogo solo lo pueden leer cuentas de Comillas.
