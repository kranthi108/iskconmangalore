import { Hono } from 'hono'
import { generateHarinamCertificate } from '../services/generateCertificate'
import { sendHarinamCertificate } from '../services/aisensy'
import { calculateCumulativeRounds, formatDateForCertificate, generateCertificateFilename } from '../utils/harinamUtils'
import type { Env } from '../types/env'
import type { HarinamEntry } from '../utils/harinamUtils'

interface BatchCertificateRequest {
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

const app = new Hono<Env>()

// Upload endpoint for batch script with API key authentication
app.post('/upload', async (c) => {
  try {
    // Simple API key authentication
    const apiKey = c.req.header('X-API-Key')
    const uploadApiKey = c.env.CERTIFICATE_UPLOAD_API_KEY || process.env.CERTIFICATE_UPLOAD_API_KEY
    
    if (!apiKey || apiKey !== uploadApiKey) {
      console.error('[Certificates] Unauthorized upload attempt')
      return c.json({ error: 'Unauthorized' }, 401)
    }
    
    const body = await c.req.json()
    const { objectKey, fileData, contentType } = body
    
    if (!objectKey || !fileData) {
      return c.json({ error: 'objectKey and fileData are required' }, 400)
    }
    
    // Convert base64 back to Uint8Array
    const binaryString = Buffer.from(fileData, 'base64').toString('binary')
    const buffer = new Uint8Array(binaryString.length)
    for (let i = 0; i < binaryString.length; i++) {
      buffer[i] = binaryString.charCodeAt(i)
    }
    
    // Upload to R2
    await c.env.CERTIFICATES_BUCKET.put(objectKey, buffer, {
      httpMetadata: {
        contentType: contentType || 'application/pdf',
      },
    })
    
    const r2PublicUrl = c.env.R2_PUBLIC_URL
    const fileUrl = `${r2PublicUrl}/${objectKey}`
    
    return c.json({ success: true, url: fileUrl })
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error'
    console.error('[Certificates] Upload failed:', message)
    return c.json({ error: 'Upload failed', message }, 500)
  }
})

app.post('/batch', async (c) => {
  try {
    const body = await c.req.json() as BatchCertificateRequest
    
    if (!body.eventName) {
      return c.json({ error: 'eventName is required' }, 400)
    }
    if (!Array.isArray(body.entries)) {
      return c.json({ error: 'entries must be an array' }, 400)
    }

    const r2PublicUrl = c.env.R2_PUBLIC_URL
    if (!r2PublicUrl) {
      return c.json({ error: 'R2_PUBLIC_URL not configured' }, 500)
    }

    const apiKey = c.env.ASENSY_API_KEY
    if (!apiKey) {
      return c.json({ error: 'ASENSY_API_KEY not configured' }, 500)
    }

    // Calculate cumulative rounds
    const cumulativeData = calculateCumulativeRounds(body.entries)
    const certificateDate = formatDateForCertificate(new Date())
    const certificateFolder = 'harinamcerts'

    const results: ProcessingResult[] = []

    for (const devoteeData of cumulativeData) {
      const { devoteeName, phone, totalRounds } = devoteeData
      
      try {
        console.log(`Processing certificate for ${devoteeName} (${phone}) - ${totalRounds} rounds`)
        
        // Generate certificate PDF
        const certificateData = {
          devoteeName,
          totalRounds,
          certificateDate,
          eventName: body.eventName
        }
        
        const pdfBuffer = await generateHarinamCertificate(certificateData)
        const filename = generateCertificateFilename(devoteeName, totalRounds)
        
        console.log(`Generated certificate: ${filename}`)
        
        // Upload to R2
        const objectKey = `${certificateFolder}/${filename}`
        await c.env.CERTIFICATES_BUCKET.put(objectKey, pdfBuffer, {
          httpMetadata: {
            contentType: "application/pdf",
          },
        })
        
        const certificateUrl = `${r2PublicUrl}/${objectKey}`
        console.log(`Uploaded certificate to: ${certificateUrl}`)
        
        // Send via WhatsApp
        await sendHarinamCertificate(
          {
            phoneNumber: phone,
            recipientName: devoteeName,
            totalRounds,
            pdfUrl: certificateUrl,
            fileName: filename
          },
          apiKey,
          'skjharinam26'
        )
        
        console.log(`✅ Certificate sent successfully to ${devoteeName}`)
        
        results.push({
          success: true,
          devoteeName,
          phone,
          totalRounds,
          certificateUrl
        })
      } catch (error) {
        const errorMessage = error instanceof Error ? error.message : 'Unknown error'
        console.error(`❌ Failed to process ${devoteeName}: ${errorMessage}`)
        
        results.push({
          success: false,
          devoteeName,
          phone,
          totalRounds,
          error: errorMessage
        })
      }
    }

    // Return summary
    const successful = results.filter(r => r.success).length
    const failed = results.filter(r => !r.success).length

    return c.json({
      summary: {
        total: results.length,
        successful,
        failed
      },
      results
    })
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error'
    console.error('[Certificates] Batch processing failed:', message)
    return c.json({ error: 'Batch processing failed', message }, 500)
  }
})

export default app