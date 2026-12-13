
import { claimNextDelivery } from "./delivery.worker.js"
import { processDelivery } from "./delivery.processor.js"

const POLL_INTERVAL_MS = 1000

const sleep = (ms: number)=>{
    return new Promise<void>((resolve)=>{
        setTimeout(resolve, ms)
    })
}

export const runWorker = async(signal?: AbortSignal)=>{
    console.log("Delivery worker started")

    while(!signal?.aborted){
        try{
            const delivery = await claimNextDelivery()

            if(!delivery){
                await sleep(POLL_INTERVAL_MS)
                continue
            }

            if(!delivery.claimToken){
                throw new Error("Claimed delivery has no claim token")
            }

            await processDelivery(
                delivery.deliveryId,
                delivery.claimToken
            )

        }catch(error){
            console.error("Worker error:", error)
            await sleep(POLL_INTERVAL_MS)
        }
    }

    console.log("Delivery worker stopped")
}
