import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'

const read=file=>readFileSync(new URL('../'+file,import.meta.url),'utf8')

test('当前版本与锁文件一致，更新记录有对应正文且版本号不重复',()=>{
  const {version}=JSON.parse(read('package.json'))
  const lock=JSON.parse(read('package-lock.json'))
  assert.equal(lock.version,version)
  assert.equal(lock.packages[''].version,version)
  const versions=new Set()
  for(const section of read('CHANGELOG.md').split(/^## /m)){
    const number=section.match(/^(\d+\.\d+\.\d+)\b/)?.[1]
    if(!number) continue
    assert.ok(!versions.has(number),number+' 的同版修正请写在原条目下')
    assert.ok(section.split('\n').slice(1).join('\n').trim(),number+' 缺少更新内容')
    versions.add(number)
  }
  assert.ok(versions.has(version),'请在 CHANGELOG.md 中记录 '+version+' 的改动')
})
