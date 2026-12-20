export const homeCopy = {
  id: {
    title:'Logam mulia dan saham AS',sub:'Spot · Dana penuh · Tanpa leverage · Harga langsung',start:'Mulai transaksi',prices:'Lihat harga',
    trust:['Keamanan tingkat bank','Eksekusi instan','Data langsung'],marketsTitle:'Pasar dan layanan',
    markets:{Trading:['Logam mulia','Emas, perak, platinum dan paladium'],USStocks:['Saham AS','Order pasar dan limit, termasuk uranium'],Physical:['Logam fisik','Penukaran dan pengiriman batangan'],Wallet:['Dompet','Fiat, logam dan kripto'],Lending:['Pinjaman','Agunan logam, kripto atau token saham AS'],Staking:['Staking','Imbal hasil aset']},
    eve:'Sebagian biaya transaksi dikembalikan dalam token EVE',eveCta:'Lihat EVE saya'
  },
  vi: {
    title:'Kim loại quý và cổ phiếu Mỹ',sub:'Giao ngay · Đủ vốn · Không đòn bẩy · Giá trực tiếp',start:'Bắt đầu giao dịch',prices:'Xem giá',
    trust:['Bảo mật cấp ngân hàng','Khớp lệnh nhanh','Dữ liệu trực tiếp'],marketsTitle:'Thị trường và dịch vụ',
    markets:{Trading:['Kim loại quý','Vàng, bạc, bạch kim và paladi'],USStocks:['Cổ phiếu Mỹ','Lệnh thị trường và giới hạn, gồm ngành uranium'],Physical:['Vàng bạc vật chất','Đổi và giao vàng bạc thỏi'],Wallet:['Ví','Tiền pháp định, kim loại và tiền số'],Lending:['Vay','Thế chấp kim loại, tiền số hoặc cổ phiếu Mỹ dạng token'],Staking:['Staking','Lợi tức từ tài sản']},
    eve:'Hoàn một phần phí giao dịch bằng token EVE',eveCta:'Xem EVE của tôi'
  },
  th: {
    title:'โลหะมีค่าและหุ้นสหรัฐ',sub:'สปอต · ใช้เงินเต็มจำนวน · ไม่มีเลเวอเรจ · ราคาสด',start:'เริ่มซื้อขาย',prices:'ดูราคา',
    trust:['ความปลอดภัยระดับธนาคาร','ดำเนินการทันที','ข้อมูลสด'],marketsTitle:'ตลาดและบริการ',
    markets:{Trading:['โลหะมีค่า','ทอง เงิน แพลทินัม และพัลลาเดียม'],USStocks:['หุ้นสหรัฐ','คำสั่งตลาดและกำหนดราคา รวมกลุ่มยูเรเนียม'],Physical:['ทองและเงินแท่ง','แลกและจัดส่งโลหะแท่ง'],Wallet:['กระเป๋าเงิน','เงินตรา โลหะและคริปโต'],Lending:['สินเชื่อ','ค้ำด้วยโลหะ คริปโตหรือหุ้นสหรัฐในรูปโทเคน'],Staking:['สเตก','ผลตอบแทนจากสินทรัพย์']},
    eve:'คืนค่าธรรมเนียมบางส่วนเป็นโทเคน EVE',eveCta:'ดู EVE ของฉัน'
  },
  zh: {
    title: '一站式贵金属和美股交易平台',
    sub: '现货交易 · 足额结算 · 无杠杆 · 实时报价',
    start: '开始交易',
    prices: '查看行情',
    trust: ['银行级安全', '即时成交', '实时行情'],
    marketsTitle: '交易与服务',
    markets: {
      Trading: ['贵金属交易', '黄金、白银、铂金、钯金即时兑换'],
      USStocks: ['美股', '市价 / 限价下单，含铀产业专区'],
      Physical: ['实物金银', '金条银条兑换与配送'],
      Wallet: ['钱包', '法币、贵金属、加密资产统一管理'],
      Lending: ['借贷', '贵金属、加密货币及代币化美股抵押'],
      Staking: ['质押', '持有资产获取收益'],
    },
    eve: '每笔交易的手续费按比例返还 EVE 奖励代币',
    eveCta: '查看我的 EVE',
  },
  en: {
    title: 'One-stop Precious Metals & US Stocks Trading',
    sub: 'Spot trading · Fully funded · No leverage · Live quotes',
    start: 'Start Trading',
    prices: 'View Prices',
    trust: ['Bank-grade security', 'Instant execution', 'Live market data'],
    marketsTitle: 'Markets & Services',
    markets: {
      Trading: ['Metals Trading', 'Instant swaps in gold, silver, platinum, palladium'],
      USStocks: ['US Stocks', 'Market / limit orders, incl. uranium sector'],
      Physical: ['Physical Bullion', 'Bar redemption and delivery'],
      Wallet: ['Wallet', 'Fiat, metals and crypto in one place'],
      Lending: ['Lending', 'Borrow against metals, crypto or tokenized US shares'],
      Staking: ['Staking', 'Earn yield on holdings'],
    },
    eve: 'Every trade rebates part of its fee as EVE reward tokens',
    eveCta: 'View my EVE',
  },
};

export const getHomeCopy = (language) => homeCopy[language] || homeCopy.en;