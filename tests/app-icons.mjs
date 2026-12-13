import {chromium} from 'playwright'
const browser=await chromium.launch({channel:process.env.CHANNEL||'chrome'})
try{
  for(const size of [192,512]){
    const page=await browser.newPage({viewport:{width:size,height:size}})
    await page.setContent(`<body style="margin:0"><svg viewBox="0 0 256 256">
      <rect width="256" height="256" fill="#254f6b"/>
      <path d="M42 198L98 50M214 198L158 50" stroke="#fcf3dd" stroke-width="14"/>
      <path d="M128 48v26m0 16v39m0 19v46" stroke="#fcf3dd" stroke-width="10"/>
      <path d="M30 215H226" stroke="#f5af66" stroke-width="18"/>
    </svg>`)
    await page.screenshot({path:'drive-'+size+'.png'})
    await page.close()
  }
}finally{await browser.close()}
