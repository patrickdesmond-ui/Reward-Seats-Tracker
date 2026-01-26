# Qantas Reward Seat Tracker

A personal tool to automatically monitor Qantas Classic Reward seat availability. Designed for Platinum frequent flyer members who want to track status-based availability.

## Features

- **Web UI** accessible from any device (phone, tablet, computer)
- **Authenticated search** - logs into Qantas to see Platinum-only availability
- **Multiple route tracking** - monitor 2-4 routes simultaneously (outbound + return)
- **Automatic scanning** - runs every 6-12 hours (configurable)
- **Email alerts** - get notified when new seats appear
- **Password protected** - secure access to your tracker

---

## Deploy to Railway (Recommended)

Railway is a cloud platform that will host your tracker 24/7. You can access it from any device including your iPad.

### Step 1: Create a Railway Account

1. Go to **https://railway.app** on your iPad
2. Tap **"Login"** in the top right
3. Choose **"Login with GitHub"**
4. If you don't have a GitHub account, create one first at github.com
5. Authorize Railway to access your GitHub

### Step 2: Create a New Project

1. Once logged in, tap **"New Project"**
2. Select **"Deploy from GitHub repo"**
3. Find and select **"Reward-Seats-Tracker"** from your repositories
4. Railway will start deploying automatically

### Step 3: Add Environment Variables

This is important! You need to set your app password.

1. In your Railway project, tap on the **"Reward-Seats-Tracker"** service
2. Go to the **"Variables"** tab
3. Add these variables by tapping **"+ New Variable"**:

| Variable Name | Value | Description |
|--------------|-------|-------------|
| `APP_PASSWORD` | (choose a password) | Password to access your tracker |
| `NODE_ENV` | `production` | Tells the app it's in production |

**Example:**
- `APP_PASSWORD` = `MySecretPassword123`

4. Tap **"Add"** after each one

### Step 4: Wait for Deployment

1. Railway will rebuild with your new settings
2. This takes about 3-5 minutes
3. You'll see a green checkmark when it's done

### Step 5: Get Your App URL

1. Go to the **"Settings"** tab of your service
2. Under **"Domains"**, tap **"Generate Domain"**
3. Railway will create a URL like `reward-seats-tracker-xxxx.up.railway.app`
4. **Save this URL** - this is how you'll access your tracker!

### Step 6: Access Your Tracker

1. Open the Railway URL in your iPad browser
2. Enter the `APP_PASSWORD` you set earlier
3. You're in!

---

## First-Time Setup (After Deployment)

Once you can access your tracker:

### 1. Configure Qantas Login

1. Tap **"Settings"** in the navigation
2. Enter your **Qantas Frequent Flyer number**
3. Enter your **Qantas password**
4. Tap **"Test Login"** to verify it works

### 2. Configure Email Alerts

For Gmail (recommended):

1. On your computer or phone, go to https://myaccount.google.com/apppasswords
2. You need 2-Step Verification enabled on your Google account
3. Create a new app password (name it "Reward Tracker")
4. Copy the 16-character password

In your tracker settings:
- **Send alerts to**: your-email@gmail.com
- **SMTP Host**: smtp.gmail.com
- **SMTP Port**: 587
- **SMTP Username**: your-email@gmail.com
- **SMTP Password**: (paste the 16-character app password)

Tap **"Send Test Email"** to verify it works.

### 3. Add Your Routes

1. Tap **"Routes"** in the navigation
2. Tap **"+ Add Route"**
3. Fill in:
   - **Name**: e.g., "June Trip to SF"
   - **From**: SYD (Sydney)
   - **To**: SFO (San Francisco)
   - **Dates**: Your travel window
   - **Cabin Classes**: Check Business and/or First
4. Tap **"Save Route"**

Repeat for your other routes (LAX, JFK, DFW, etc.)

**Tip:** Tap "Duplicate" on a route to create the return leg with origin/destination swapped.

### 4. Run Your First Search

1. Go to **"Dashboard"**
2. Tap **"Run Search Now"**
3. Wait for it to complete (may take several minutes)
4. Check **"Results"** to see what was found

---

## How It Works

- The tracker runs automatically every 6-12 hours (you can adjust this in Settings)
- When new reward seats appear on your routes, you'll get an email
- You can also manually run a search anytime from the Dashboard
- All your settings and results are saved in the cloud

---

## Costs

**Railway Pricing:**
- Free trial with $5 credit
- After that, approximately **$5-7/month** for this app
- You can add a credit card in Railway settings

---

## Troubleshooting

**"Test Login" fails:**
- Double-check your FF number and password
- Make sure you can log into qantas.com manually first
- Qantas might be asking for 2FA - try logging in on their website first

**Not receiving emails:**
- Check your spam folder
- Make sure you used a Gmail App Password, not your regular password
- Verify SMTP settings are correct

**App won't deploy:**
- Check the "Deployments" tab in Railway for error messages
- Make sure all environment variables are set

**Forgot your app password:**
- Go to Railway → Variables tab
- Update the `APP_PASSWORD` variable
- The app will restart with the new password

---

## Privacy & Security

- Your Qantas credentials are stored only in your own Railway instance
- The app password protects your tracker from unauthorized access
- All data stays in your personal Railway account
- This is a personal tool - don't share your Railway URL publicly

---

## Local Development (Optional)

If you want to run this on your own computer:

```bash
git clone https://github.com/YOUR_USERNAME/Reward-Seats-Tracker.git
cd Reward-Seats-Tracker
npm install
npx playwright install chromium
npm run build
npm start
```

Then open http://localhost:3000

---

## Disclaimer

This tool is for personal use only. It automates browser interactions with Qantas.com using your own credentials. Use responsibly and respect Qantas terms of service.
