import {beforeEach, it, describe, expect} from "vitest"
import prisma from "../../src/lib/prisma.js"
import { cleanDatabase } from "../helpers/database.js"
import { createTestUser } from "../helpers/users.js"
import { createEndpoint } from "../../src/modules/endpoint/endpoint.service.js"
import { publishEvent } from "../../src/modules/events/events.service.js"
import {claimNextDelivery} from "../../src/workers/delivery.worker.js"

let user: Awaited<ReturnType<typeof createTestUser>>


beforeEach(async()=>{
    await cleanDatabase();
    user = await createTestUser()
})

describe("Delivery cliam intergration", ()=>{
    it("claims a pending delivery whose schedule has arrived", async()=>{
                await createEndpoint(
                 "https://example.webhook.com",
                 ["payment.completed"],
                 user.userId
                )
                
                await publishEvent(user.userId, {
                   type: "payment.completed",
                   payload: {
                   paymentId: "pay_123",
                   amount: 5000
                }
                })
                
                const result = await claimNextDelivery()
                const delivery = await prisma.delivery.findUnique({
                    where: {
                      deliveryId: result!.deliveryId
                   }
                })
                expect(result).not.toBeNull()
                expect(delivery?.status).toBe("PROCESSING")
                expect(result?.status).toBe("PROCESSING")
                
    })

    it("Returns null when there are no pending deliveries", async()=>{
        const result = await claimNextDelivery()
         expect(result).toBeNull()
    })
    it("Returns null for future deliveries", async()=>{
        await createEndpoint(
                 "https://example.webhook.com",
                 ["payment.completed"],
                 user.userId
                )
                
                const event = await publishEvent(user.userId, {
                   type: "payment.completed",
                   payload: {
                   paymentId: "pay_123",
                   amount: 5000
                }
                })

        const futureDate = new Date(Date.now() + 5 * 60 * 1000);
        await prisma.delivery.updateMany({
            where: {
                eventId: event.eventId
            },
            data: {
                nextAttemptAt: futureDate
            }
        })

        const result = await claimNextDelivery()
        expect(result).toBeNull()

    })
    it("returns 1 succesfull claim when 2 workers attempt to claim a single delivery", async()=>{
        await createEndpoint(
                 "https://example.webhook.com",
                 ["payment.completed", "payment.failed"],
                 user.userId
                )
                
                await publishEvent(user.userId, {
                   type: "payment.completed",
                   payload: {
                   paymentId: "pay_123",
                   amount: 5000
                }
                })
                await publishEvent(user.userId, {
                   type: "payment.failed",
                   payload: {
                   paymentId: "pay_123",
                   amount: 5000
                }
                })
             

        const results = await Promise.all([
             claimNextDelivery(),
             claimNextDelivery()
        ])

        expect(results.filter(r=>r !== null)).toHaveLength(2)

        expect(
            new Set(results.map(r=>r?.deliveryId)).size
        ).toBe(2)
        
        
        })
        it("Checks if worker can reclaim an expired delivery", async()=>{
            await createEndpoint(
                 "https://example.webhook.com",
                 ["payment.completed"],
                 user.userId
                )
                
                await publishEvent(user.userId, {
                   type: "payment.completed",
                   payload: {
                   paymentId: "pay_123",
                   amount: 5000
                }
                })

                const firstClaim = await claimNextDelivery()

                expect(firstClaim).not.toBeNull()
                expect(firstClaim?.status).toBe("PROCESSING")
                expect(firstClaim?.claimToken).toEqual(expect.any(String))

                await prisma.delivery.update({
                    where: {
                        deliveryId: firstClaim!.deliveryId
                    },
                    data: {
                        leaseExpiresAt: new Date(Date.now() - 1000)
                    }
                })

                const secondClaim = await claimNextDelivery()

                expect(secondClaim).not.toBeNull()
                expect(secondClaim?.deliveryId).toBe(firstClaim?.deliveryId)
                expect(secondClaim?.status).toBe("PROCESSING")
                expect(secondClaim?.claimToken).not.toBe(firstClaim?.claimToken)
                expect(secondClaim?.leaseExpiresAt!.getTime()).toBeGreaterThan(Date.now())
        })
})
