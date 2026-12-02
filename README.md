# ClimaWatt · Control Eléctrico A/C (PWA)

Aplicación web progresiva (PWA) mobile-first con estética de **neumorfismo oscuro** (`#1e2024`) para llevar el control diario del consumo eléctrico de un aire acondicionado.

## Stack Tecnológico

- **Frontend:** Astro + Angular standalone (`@analogjs/astro-angular`) + TypeScript estricto
- **Estilos:** Tailwind CSS v4 (`@tailwindcss/vite`) con utilidades neumórficas oscuras
- **Backend / Auth / Storage:** Supabase (PostgreSQL + RLS + Supabase Auth + Storage)
- **Utilidades cliente:** Compresión WebP nativa con `<canvas>`, `html-to-image` (exportación PNG) y `xlsx` (importación Excel/CSV)
- **Despliegue:** Vercel (`@astrojs/vercel`)

---

## 1. Configurar Supabase

1. Crea un proyecto nuevo en [Supabase](https://supabase.com/).
2. Ve a **SQL Editor** -> **New query**, pega el contenido completo de [`supabase/schema.sql`](./supabase/schema.sql) y ejecútalo (**Run**).
   - Esto crea las tablas `profiles`, `settings` (tarifa inicial `$0.25/kWh`) y `readings`.
   - Crea el trigger `on_auth_user_created` que asigna automáticamente el rol `consultor` a cada usuario nuevo.
   - Habilita políticas **Row Level Security (RLS)** estrictas: cualquier usuario autenticado puede leer (`SELECT`), pero solo `gestor` puede crear, editar o eliminar registros y subir/eliminar fotos en el bucket privado `meter-photos`.
3. En **Authentication -> Providers**, asegúrate de que **Email** esté habilitado.

### Asignar rol `gestor` o `consultor`

Por seguridad, cualquier cuenta creada desde la app o desde Authentication inicia con rol **`consultor`** (solo lectura). Para promover un usuario a **`gestor`**, ejecuta en el **SQL Editor** de Supabase:

```sql
update public.profiles
set role = 'gestor'
where email = 'tu-correo@ejemplo.com';
```

Para devolver un usuario a solo lectura:

```sql
update public.profiles
set role = 'consultor'
where email = 'usuario@ejemplo.com';
```

---

## 2. Variables de Entorno y Desarrollo Local

Requiere **Node.js `>= 22.23.4`** y **npm**.

1. Copia `.env.example` a `.env` y completa tus credenciales (ubicadas en **Supabase -> Project Settings -> API**):

   ```bash
   cp .env.example .env
   ```

   ```env
   PUBLIC_SUPABASE_URL=https://tu-proyecto.supabase.co
   PUBLIC_SUPABASE_ANON_KEY=tu-supabase-anon-key
   ```

2. Instala dependencias y arranca el entorno de desarrollo:

   ```bash
   npm install
   npm run dev
   ```

3. Validación de tipos y build de producción:

   ```bash
   npm run check
   npm run build
   ```

---

## 3. Despliegue en Vercel

1. Sube el repositorio a GitHub, GitLab o Bitbucket e impórtalo en **Vercel** (Framework Preset: **Astro**).
2. En **Settings -> Environment Variables** de Vercel, agrega:
   - `PUBLIC_SUPABASE_URL`
   - `PUBLIC_SUPABASE_ANON_KEY`
3. Haz clic en **Deploy**. El adaptador `@astrojs/vercel` y `vercel.json` están preconfigurados para servir la PWA (`manifest.json` y `sw.js`) con HTTPS y cabeceras óptimas.
4. En **Supabase -> Authentication -> URL Configuration**, añade la URL de producción de Vercel en **Site URL** y **Redirect URLs**.

### Instalar como App en el Teléfono (PWA)

- **Android (Chrome):** Abre la URL desplegada -> menú `⋮` -> **Instalar aplicación** / **Agregar a la pantalla principal**.
- **iOS (Safari):** Abre la URL -> botón **Compartir** -> **Agregar a inicio**.
