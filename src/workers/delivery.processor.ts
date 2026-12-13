import prisma from "../lib/prisma.js"
import { sendWebhook } from "./webhook.sender.js"

const MAX_ATTEMPTS = 10
const RETRY_DELAY_MS = 30_000


export const processDelivery = async(
    deliveryId: string,
    claimToken: string
)=>{

    const currentClaim = await prisma.delivery.findFirst({
        where: {
            deliveryId,
            status: "PROCESSING",
            claimToken
        }
    })

    if(!currentClaim){
        return
    }
    const result = await sendWebhook(deliveryId)
    
    return await prisma.$transaction(async(tx)=>{
        

        const delivery = await tx.delivery.findUnique({
            where: {
                deliveryId,
            },
            select: {
                status: true,
                attemptCount: true
            }
        })

        if(!delivery || delivery.status !== "PROCESSING"){
            throw new Error("Delivery no longer processing")
        }

        const newAttemptCount = delivery.attemptCount + 1

        let status: "DELIVERED" | "PENDING" | "FAILED"
        let nextAttemptAt: Date | null = null

        if(result.success){
            status = "DELIVERED"
        } else if(newAttemptCount >= MAX_ATTEMPTS){
            status = "FAILED"
        } else {
            status = "PENDING"
            nextAttemptAt = new Date(Date.now() + RETRY_DELAY_MS)
        }

        const updated = await tx.delivery.updateMany({
            where: {
                deliveryId,
                status: "PROCESSING",
                attemptCount: delivery.attemptCount,
                claimToken
            },
            data:  {
                status,
                nextAttemptAt,
                attemptCount: {
                    increment: 1
                },
                claimToken: null,
                leaseExpiresAt: null
                
              }
        })
        if(updated.count !== 1){
            throw new Error("Delivery state changed during processsing")
        }

        await tx.deliveryAttempt.create({
            data: {
                deliveryId,
                statusCode: result.statusCode,
                error: result.error
            }
        })

        
    })
}