#!/usr/bin/env tsx

/**
 * Batch Harinam Japa Certificate Generator
 * 
 * This script processes JSON data containing devotee entries and their daily rounds,
 * generates participation certificates, and sends them via WhatsApp using Aisensy API.
 * 
 * Usage:
 *   tsx batchHarinamCertificates.ts <input.json>
 * 
 * Input JSON format:
 *   {
 *     "eventName": "Harinam Japa Marathon 2026",
 *     "entries": [
 *       {
 *         "devoteeName": "John Doe",
 *         "phone": "9876543210",
 *         "city": "Mangalore",
 *         "rounds": 16,
 *         "chantedOn": "2026-01-15"
 *       }
 *     ]
 *   }
 */

import fs from 'fs'
import path from 'path'
import { config } from 'dotenv'
import { generateHarinamCertificate } from './src/services/generateCertificate'
import { sendHarinamCertificate } from './src/services/aisensy'
import { calculateCumulativeRounds, formatDateForCertificate, generateCertificateFilename } from './src/utils/harinamUtils'
import type { HarinamEntry } from './src/utils/harinamUtils'

// Load environment variables from .env
config({ path: '.env' })

interface InputData {
  eventName: string
  entries: HarinamEntry[]
}

interface ProcessingResult {
  success: boolean
  devoteeName: string
  phone: string
  totalRounds: number
  certificateUrl?: string
  error?: string
}

// Configuration - these should be set as environment variables
const CONFIG = {
  ASENSY_API_KEY: process.env.ASENSY_API_KEY || '',
  R2_PUBLIC_URL: process.env.R2_PUBLIC_URL || '',
  CERTIFICATE_BUCKET: process.env.CERTIFICATE_BUCKET || 'iskcon-certificates',
  CERTIFICATE_FOLDER: 'harinamcerts', // Folder name within R2 bucket
  CERTIFICATE_UPLOAD_API_KEY: process.env.CERTIFICATE_UPLOAD_API_KEY || '',
  TEMPLATE_NAME: 'skjharinam26'
}

// Validate configuration
function validateConfig(): void {
  const missing: string[] = []
  
  if (!CONFIG.ASENSY_API_KEY) {
    missing.push('ASENSY_API_KEY')
  }
  if (!CONFIG.R2_PUBLIC_URL) {
    missing.push('R2_PUBLIC_URL')
  }
  if (!CONFIG.CERTIFICATE_UPLOAD_API_KEY) {
    missing.push('CERTIFICATE_UPLOAD_API_KEY')
  }
  
  if (missing.length > 0) {
    throw new Error(
      `Missing required environment variables: ${missing.join(', ')}\n` +
      `Please set these in your server/.env file or as environment variables.\n` +
      `Required variables:\n` +
      `- ASENSY_API_KEY: Your Aisensy API key\n` +
      `- R2_PUBLIC_URL: Your deployed Cloudflare Worker URL\n` +
      `- CERTIFICATE_UPLOAD_API_KEY: API key for certificate upload authentication`
    )
  }
}

// Read and parse input JSON
function readInputData(filePath: string): InputData {
  try {
    const fileContent = fs.readFileSync(filePath, 'utf-8')
    const data = JSON.parse(fileContent) as InputData
    
    if (!data.eventName) {
      throw new Error('Input JSON must contain "eventName" field')
    }
    if (!Array.isArray(data.entries)) {
      throw new Error('Input JSON must contain "entries" array')
    }
    
    // Validate and normalize entry data
    data.entries = data.entries.map(entry => {
      // Handle different field name variations
      if (!entry.devoteeName && entry.name) {
        entry.devoteeName = entry.name
      }
      
      // Validate required fields
      if (!entry.devoteeName) {
        throw new Error('Each entry must have "devoteeName" field')
      }
      if (!entry.phone) {
        throw new Error('Each entry must have "phone" field')
      }
      if (!entry.rounds || typeof entry.rounds !== 'number') {
        throw new Error('Each entry must have valid "rounds" field')
      }
      if (!entry.chantedOn) {
        throw new Error('Each entry must have "chantedOn" field')
      }
      
      return entry
    })
    
    return data
  } catch (error) {
    throw new Error(`Failed to read input file: ${error instanceof Error ? error.message : 'Unknown error'}`)
  }
}

// Upload certificate to R2 via API endpoint
async function uploadCertificateToR2(
  pdfBuffer: Uint8Array, 
  filename: string
): Promise<string> {
  const objectKey = `${CONFIG.CERTIFICATE_FOLDER}/${filename}`
  console.log(`Uploading ${filename} to R2 bucket: ${CONFIG.CERTIFICATE_BUCKET}/${objectKey}`)
  
  // Convert Uint8Array to base64 for API transmission
  const base64 = Buffer.from(pdfBuffer).toString('base64')
  
  // Upload via Cloudflare Workers API endpoint
  // Note: You need to deploy the worker first and use your actual worker URL
  const workerUrl = CONFIG.R2_PUBLIC_URL.replace(/\/$/, '')
  const uploadResponse = await fetch(`${workerUrl}/api/certificates/upload`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-API-Key': CONFIG.CERTIFICATE_UPLOAD_API_KEY
    },
    body: JSON.stringify({
      objectKey,
      fileData: base64,
      contentType: 'application/pdf'
    })
  })
  
  if (!uploadResponse.ok) {
    const errorText = await uploadResponse.text()
    throw new Error(`R2 upload failed: ${uploadResponse.status} - ${errorText}`)
  }
  
  const uploadResult = await uploadResponse.json()
  return uploadResult.url || `${CONFIG.R2_PUBLIC_URL}/${objectKey}`
}

// Process single devotee
async function processDevotee(
  devoteeData: ReturnType<typeof calculateCumulativeRounds>[0],
  eventName: string,
  certificateDate: string
): Promise<ProcessingResult> {
  const { devoteeName, phone, totalRounds } = devoteeData
  
  try {
    console.log(`Processing certificate for ${devoteeName} (${phone}) - ${totalRounds} rounds`)
    
    // Generate certificate PDF
    const certificateData = {
      devoteeName,
      totalRounds,
      certificateDate,
      eventName
    }
    
    const pdfBuffer = await generateHarinamCertificate(certificateData)
    const filename = generateCertificateFilename(devoteeName, totalRounds)
    
    console.log(`Generated certificate: ${filename}`)
    
    // Upload to R2
    const certificateUrl = await uploadCertificateToR2(pdfBuffer, filename)
    console.log(`Uploaded certificate to: ${certificateUrl}`)
    
    // Send via WhatsApp
    await sendHarinamCertificate(
      {
        phoneNumber: phone,
        recipientName: devoteeName,
        totalRounds,
        pdfUrl: certificateUrl,
        fileName: filename // Use 'fileName' to match the interface
      },
      CONFIG.ASENSY_API_KEY,
      CONFIG.TEMPLATE_NAME
    )
    
    console.log(`✅ Certificate sent successfully to ${devoteeName}`)
    
    return {
      success: true,
      devoteeName,
      phone,
      totalRounds,
      certificateUrl
    }
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error'
    console.error(`❌ Failed to process ${devoteeName}: ${errorMessage}`)
    
    return {
      success: false,
      devoteeName,
      phone,
      totalRounds,
      error: errorMessage
    }
  }
}

// Main processing function
async function main(): Promise<void> {
  try {
    // Check command line arguments
    const args = process.argv.slice(2)
    if (args.length === 0) {
      console.error('Usage: tsx batchHarinamCertificates.ts <input.json>')
      process.exit(1)
    }
    
    const inputFilePath = args[0]
    
    // Validate configuration
    validateConfig()
    
    // Read input data
    console.log('Reading input data...')
    const inputData = readInputData(inputFilePath)
    console.log(`Found ${inputData.entries.length} entries for event: ${inputData.eventName}`)
    
    // Calculate cumulative rounds
    console.log('Calculating cumulative rounds...')
    const cumulativeData = calculateCumulativeRounds(inputData.entries)
    console.log(`Processing ${cumulativeData.length} unique devotees`)
    
    // Generate certificate date
    const certificateDate = formatDateForCertificate(new Date())
    
    // Process each devotee
    const results: ProcessingResult[] = []
    
    for (const devoteeData of cumulativeData) {
      const result = await processDevotee(devoteeData, inputData.eventName, certificateDate)
      results.push(result)
      
      // Add small delay between API calls to avoid rate limiting
      await new Promise(resolve => setTimeout(resolve, 1000))
    }
    
    // Print summary
    console.log('\n=== Processing Summary ===')
    const successful = results.filter(r => r.success).length
    const failed = results.filter(r => !r.success).length
    
    console.log(`Total processed: ${results.length}`)
    console.log(`Successful: ${successful}`)
    console.log(`Failed: ${failed}`)
    
    if (failed > 0) {
      console.log('\nFailed devotees:')
      results.filter(r => !r.success).forEach(r => {
        console.log(`- ${r.devoteeName} (${r.phone}): ${r.error}`)
      })
    }
    
    // Save results to file
    const resultsPath = path.join(process.cwd(), 'certificate-results.json')
    fs.writeFileSync(resultsPath, JSON.stringify(results, null, 2))
    console.log(`\nResults saved to: ${resultsPath}`)
    
    process.exit(failed > 0 ? 1 : 0)
  } catch (error) {
    console.error('Fatal error:', error instanceof Error ? error.message : error)
    process.exit(1)
  }
}

// Run the script
main()
