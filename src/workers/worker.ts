import { runWorker } from "./worker.runner.js"

runWorker().catch((error)=>{
    console.error("Fatal worker error:", error)
    process.exitCode = 1
})