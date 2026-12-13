import prisma from "../lib/prisma.js"
import { randomUUID } from "node:crypto"

const LEASE_DURATION_MS = 60_000


export const claimNextDelivery = async()=>{
 
    for(let attempt =0; attempt< 3; attempt++){
        const now = new Date()
    const delivery = await prisma.delivery.findFirst({
    //     where: {
    //         status: "PENDING",
    //         nextAttemptAt: {
    //             lte: now
    //         }
    //     },
    //     orderBy: {
    //         nextAttemptAt: "asc"
    //     }

          where: {
            OR: [
                {
                    status: "PENDING",
                    nextAttemptAt: {
                        lte: now
                    }
                },
                {
                    status: "PROCESSING",
                    leaseExpiresAt: {
                        lte: now
                    }
                }
            ]
          },
          orderBy: {
            nextAttemptAt: "asc"
          }
    })

    if(!delivery){
        return null
    }

       const claimToken = randomUUID()

    const leaseExpiresAt = new Date(
        Date.now() + LEASE_DURATION_MS
    )
    const claimed = await prisma.delivery.updateMany({
        // where: {
        //     deliveryId: delivery.deliveryId,
        //     status: "PENDING",
        //     nextAttemptAt: {
        //         lte: now
        //     }
        // },
        // data: {
        //     status: "PROCESSING"
        // }
        where: {
            OR: [
                {
                    deliveryId: delivery.deliveryId,
                    status: "PENDING",
                    nextAttemptAt: {
                        lte: now
                    }
                },
                {
                    deliveryId: delivery.deliveryId,
                    status: "PROCESSING",
                    leaseExpiresAt: {
                        lte: now
                    }
                }
            ]
        }, 
        data: {
            status: "PROCESSING",
            claimToken,
            leaseExpiresAt
        }
    })
    if(claimed.count === 0){
        continue
    }
    return await prisma.delivery.findUnique({
        where: {
           deliveryId: delivery.deliveryId
        }
    })
    }

    return null
}