# Photographers Site

This is a photographer’s website where visitors can view his work through albums, photos, and videos. The site is custom-built and includes an admin panel that allows the photographer to manage content without modifying the code. Access is granted via a secret passphrase submitted in the contact form. If the phrase is correct, a magic link is sent to the administrator’s email. This link has a limited validity period and can only be used once; opening it in a browser logs the administrator into the admin panel. For security during verification, only the hash of the token is stored in the database. From there, the admin can edit text content, biography, and contact details, as well as manage images and background videos. They can also add, edit, or remove albums and photos, adjust their display order, publish or hide content, manage 3D assets, and view visitor messages. The application uses PostgreSQL for data storage and Cloudinary for storing media files.

## How to run

Requires Node.js 20+ (includes npm) and PostgreSQL 14+. Docker is not required.

Commands below use Windows PowerShell. On macOS/Linux, use `npm` / `npx` instead of `npm.cmd` / `npx.cmd`, and `cp` instead of `Copy-Item`.

1. Clone or download the repository and open a terminal in the project folder (the folder containing `index.html`).

2. Start PostgreSQL and create an empty database named `photographer_cms`, for example through pgAdmin.

3. Install the backend packages and create the configuration file. Skip the copy command if `.env` already exists:

   ```powershell
   cd server
   npm.cmd install
   Copy-Item .env.example .env
   ```

   Keep `.env` on your machine; commit only `.env.example` to GitHub. Each developer creates their own `.env`.

4. Edit `server/.env` and set the following values. Replace `USER` and `PASSWORD` with your PostgreSQL credentials, enter your admin email, and choose two different secret phrases:

   ```env
   DATABASE_URL=postgresql://USER:PASSWORD@localhost:5432/photographer_cms?schema=public
   CORS_ORIGINS=http://localhost:3000
   ADMIN_LOGIN_REDIRECT_URL=http://localhost:3000/admin/index.html
   ADMIN_EMAIL=your-email@example.com
   ADMIN_TRIGGER_SECRET=your-private-login-phrase
   CSRF_SECRET=your-separate-csrf-secret
   ```

5. In the same terminal, prepare the database:

   ```powershell
   npm.cmd run prisma:generate
   npx.cmd prisma migrate deploy
   ```

   On the first setup with an empty database, seed the initial content required by the admin's Home Content section:

   ```powershell
   npm.cmd run db:seed
   ```

   Run this once on a new local database. Running it again replaces existing content with sample data.

6. Start the backend from `server/`:

   ```powershell
   npm.cmd run dev
   ```

7. Open a second terminal in the project folder and start the website:

   ```powershell
   npx.cmd serve . -l 3000
   ```

   If prompted to install `serve`, type `y` and press Enter.

8. Open [http://localhost:3000](http://localhost:3000). Port `4000` serves the API; a `404` at `http://localhost:4000/` is expected.

For later runs, keep PostgreSQL running and repeat steps 6–8. Leave both terminals open; press `Ctrl+C` in each to stop.

**Admin login:** Submit the exact `ADMIN_TRIGGER_SECRET` value as the message in the website's contact form. With `RESEND_API_KEY` left empty, the login link appears in the backend terminal. Open it in the same browser to access the admin dashboard.

**File uploads:** Set `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY` and `CLOUDINARY_API_SECRET` in `server/.env`. Set `RESEND_API_KEY` and `EMAIL_FROM` only if you want to send real emails.

## Diagrams

**Site overview**

![Site overview](doc/diagrams/site%20overview.png)

**Admin login**

![Admin login](doc/diagrams/admin%20login.png)

**Album creation**

![Album creation](doc/diagrams/album%20creation.png)

**Photo upload**

![Photo upload](doc/diagrams/photo%20upload.png)

**Visitor contacts admin**

![Visitor contacts admin](doc/diagrams/visitor%20contacts%20admin.png)
