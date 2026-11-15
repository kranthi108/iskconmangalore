# Harinam Certificate Script Setup

## Installation

First, install the required dependencies:

```bash
cd server
npm install
```

## Environment Variables Setup

Create a `.env` file in the `server` directory (copy from `.env.example`):

```bash
cd server
cp .env.example .env
```

Edit the `.env` file and add your actual values:

```env
ASENSY_API_KEY=your_actual_aisensy_api_key
R2_PUBLIC_URL=https://your-worker.workers.dev
CERTIFICATE_UPLOAD_API_KEY=your_secure_random_api_key
```

Set the upload API key as a Cloudflare secret:

```bash
cd server
wrangler secret put CERTIFICATE_UPLOAD_API_KEY
# Enter your secure API key when prompted
```

### Required Variables:

- **ASENSY_API_KEY**: Your Aisensy API key for sending WhatsApp messages
- **R2_PUBLIC_URL**: Your deployed Cloudflare Worker URL (e.g., `https://iskcon-mangalore-api.workers.dev`)
  - **Note**: This should be your worker URL, not the R2 bucket URL
  - The script uploads certificates via the worker's API endpoint which then stores them in R2
- **CERTIFICATE_BUCKET**: Name of your R2 bucket for storing certificates (default: `iskcon-certificates`)
- **CERTIFICATE_FOLDER**: Folder name within R2 bucket for certificates (default: `harinamcerts`)
- **CERTIFICATE_UPLOAD_API_KEY**: API key for authenticating certificate upload requests (create a secure random string)

## Running the Script

### Basic Usage:

```bash
# From the server directory
cd server
npm run certificates harinam-certificate-sample.json
```

### Or directly with tsx:

```bash
# From the server directory
cd server
npx tsx batchHarinamCertificates.ts harinam-certificate-sample.json
```

## Input JSON Format

Create a JSON file with your Harinam data:

```json
{
  "eventName": "Harinam Japa Marathon 2026",
  "entries": [
    {
      "devoteeName": "Rajesh Kumar",
      "phone": "9876543210",
      "city": "Mangalore",
      "rounds": 16,
      "chantedOn": "2026-01-15"
    },
    {
      "devoteeName": "Priya Sharma",
      "phone": "9123456789",
      "city": "Bangalore",
      "rounds": 8,
      "chantedOn": "2026-01-15"
    }
  ]
}
```

## Output

The script will:

1. Calculate cumulative rounds for each devotee
2. Generate PDF certificates
3. Upload certificates to R2 bucket
4. Send certificates via WhatsApp using the `skjharinam26` template
5. Generate a `certificate-results.json` file with processing status

## Troubleshooting

### "Missing required environment variables" error:

Make sure you have a `.env` file in the `server` directory with the required variables set.

### Aisensy API errors:

- Verify your ASENSY_API_KEY is correct
- Check that the `skjharinam26` template exists in your Aisensy account
- Ensure phone numbers are in the correct format (10 digits for India)

### R2 upload errors:

- Verify your R2_PUBLIC_URL is correct
- Ensure your R2 bucket exists and is accessible
- Check your R2 credentials and permissions

## Notes

- The script automatically adds Indian country code (+91) to phone numbers
- Phone numbers with existing country codes are preserved
- The script includes a 1-second delay between API calls to avoid rate limiting
- Results are saved to `certificate-results.json` in the project root
