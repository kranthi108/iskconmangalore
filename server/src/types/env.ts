export type Env = {
  Bindings: {
    DATABASE_URL: string
    RAZORPAY_KEY_ID: string
    RAZORPAY_KEY_SECRET: string
    RAZORPAY_WEBHOOK_SECRET: string
    ASENSY_API_KEY: string
    ASENSY_CAMPAIGN_ID: string
    ASENSY_CAMPAIGN_NAME: string
    RECEIPTS_BUCKET: R2Bucket
    CERTIFICATES_BUCKET: R2Bucket
    R2_PUBLIC_URL: string
    CERTIFICATE_UPLOAD_API_KEY: string
    DHANANJAYA_API_URL: string
    DHANANJAYA_ACCESS_KEY: string
  }
}
