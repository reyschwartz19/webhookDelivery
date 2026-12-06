
import express from "express"
import type { Server } from "node:http"
import type { AddressInfo } from "node:net"
import {beforeAll, afterAll, it, describe, expect} from "vitest"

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
})