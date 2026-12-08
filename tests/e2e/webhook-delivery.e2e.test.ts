
import express from "express"
import type { Server } from "node:http"
import type { AddressInfo } from "node:net"
import {beforeAll, afterAll, it, describe, expect, vi, beforeEach} from "vitest"
import request from "supertest"
import app from "../../src/app.js"
import {runWorker} from "../../src/workers/worker.runner.js"
import prisma from "../../src/lib/prisma.js"
import { cleanDatabase } from "../helpers/database"
import { randomUUID } from "node:crypto"


beforeEach(async()=>{
    await cleanDatabase()
    receivedEvents.length = 0
})

let receiverServer: Server
let receiverUrl: string

const receivedEvents: unknown[] = []

beforeAll(async()=>{
    const receiver = express()

    receiver.use(express.json())

    receiver.post("/webhooks", (req,res)=>{
        receivedEvents.push(req.body)
        res.sendStatus(200)
    })

    receiverServer = await new Promise<Server>((resolve, reject)=>{
        const server = receiver.listen(0, "127.0.0.1", ()=>{
            resolve(server)
        })

        server.once("error", reject)
    })

    const address = receiverServer.address() as AddressInfo

    receiverUrl = `http://127.0.0.1:${address.port}/webhooks`
})

afterAll(async()=>{
    await new Promise<void>((resolve,reject)=>{
        receiverServer.close((error)=>{
            if(error){
                reject(error)
            }else{
                resolve()
            }
        })
    })
})


describe("Webhook E2E", ()=>{
    it("should receive a real HTTP webhook", async()=>{
        const response = await fetch(receiverUrl, {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify({
                type: "payment.completed",
                payload: {
                    amount: 5000
                }
            })
        })

        expect(response.status).toBe(200)
        expect(receivedEvents).toHaveLength(1)

        expect(receivedEvents[0]).toEqual({
            type: "payment.completed",
            payload: {
                amount: 5000
            }
        })
    })

    it("delivers a published event automatically", async()=>{
        
        const email = `john-${randomUUID()}@example.com`
        const registerResponse = await request(app)
        .post("/api/auth/register")
        .send({
            email,
            password: "TestPassword123"
        })

        expect(registerResponse.status).toBe(201)

        const apiKey = registerResponse.body.user.apiKey

        const loginResponse = await request(app)
        .post('/api/auth/login')
        .send({
            email,
            password: "TestPassword123"
        })

        expect(loginResponse.status).toBe(200)
        const token = loginResponse.body.accessToken

        const user = await prisma.user.findUnique({
        where: {
          email
          }
        })

        expect(user).not.toBeNull()

        await prisma.endpoint.create({
         data: {
           userId: user!.userId,
           url: receiverUrl,
           subscribedEvents: ["payment.completed"]
        }
        })

        const controller = new AbortController()
        const workerPromise = runWorker(controller.signal)

        try{
        const eventResponse = await request(app)
        .post("/api/events")
        .set("x-api-key", apiKey)
        .send({
            type: "payment.completed",
            payload: {
                paymentId: "pay_123",
                amount: 5000
            }
        })

        expect(eventResponse.status).toBe(201)
        expect(eventResponse.body.deliveryCount).toBe(1)

        const eventId = eventResponse.body.eventId

        expect(eventId).toEqual(expect.any(String))

        await vi.waitFor(async()=>{
            const delivery = await prisma.delivery.findFirst({
                where: {
                    eventId: eventResponse.body.eventId
                },
                include: {
                    deliveryAttempts: true
                }
            })
            expect(delivery).not.toBeNull()
            expect(delivery?.status).toBe("DELIVERED")
            expect(delivery?.attemptCount).toBe(1)
            expect(delivery?.nextAttemptAt).toBeNull()

            expect(delivery?.deliveryAttempts).toHaveLength(1)
            expect(delivery?.deliveryAttempts[0]?.statusCode).toBe(200)
            expect(delivery?.deliveryAttempts[0]?.error).toBeNull()
        }, {
            timeout: 10000,
            interval: 100
        })
         
        expect(receivedEvents).toHaveLength(1)

        expect(receivedEvents[0]).toEqual({
         id: eventId,
         type: "payment.completed",
         payload: {
           paymentId: "pay_123",
           amount: 5000
        }
       })
        
        }finally{
            controller.abort()
            await workerPromise
        }
    }, 20_000)
})