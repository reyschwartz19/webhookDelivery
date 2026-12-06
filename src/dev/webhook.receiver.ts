import express from "express"

const app = express()

app.use(express.json())

app.post("/webhooks/payments", (req,res)=>{
    console.log("Webhook received!")
    console.log("Event",req.body)

    res.status(200).json({
        message: "Webhook received succesfully"
    })
})

app.listen(4001, ()=>{
    console.log("Webhook receiver running on port 4001")
})