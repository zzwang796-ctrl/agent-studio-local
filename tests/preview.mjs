import { listen } from '../server.mjs'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
const app=await listen({port:3227,dir:mkdtempSync(join(tmpdir(),'studio-qa-'))})
console.log(app.url)

