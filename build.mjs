import {build} from 'esbuild'
import {copyFileSync,mkdirSync} from 'node:fs'
mkdirSync('dist',{recursive:true})
await build({entryPoints:['src/index.tsx'],outfile:'dist/app.js',bundle:true,target:'es2022',minify:true,jsx:'automatic',loader:{'.woff2':'binary','.svg':'dataurl'},legalComments:'external',define:{'process.env.NODE_ENV':'"production"'}})
for(const name of ['index.html','icon.svg'])copyFileSync('src/'+name,'dist/'+name)

