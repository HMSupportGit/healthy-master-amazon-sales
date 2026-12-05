export const markets = [
  {code:'US', name:'United States', id:'ATVPDKIKX0DER', region:'NA', currency:'USD'},
  {code:'CA', name:'Canada', id:'A2EUQ1WTGCTBG2', region:'NA', currency:'CAD'},
  {code:'MX', name:'Mexico', id:'A1AM78C64UM0Y8', region:'NA', currency:'MXN'},
  {code:'GB', name:'United Kingdom', id:'A1F83G8C2ARO7P', region:'EU', currency:'GBP'},
  {code:'BE', name:'Belgium', id:'AMEN7PMS3EDWL', region:'EU', currency:'EUR'},
  {code:'IN', name:'India', id:'A21TJRUUN4KGV', region:'IN', currency:'INR'},
] as const;
export const reportType = 'GET_SALES_AND_TRAFFIC_REPORT';
export type Market = typeof markets[number];
export type SalesDay = {date:string; sales:number; units:number; orderItems:number; sessions:number; pageViews:number};
export type Product = {asin:string; sku:string; sales:number; units:number; sessions:number; conversion:number; buyBox:number};
export type SalesData = {currency:string; days:SalesDay[]; products:Product[]; start:string; end:string; generatedAt:string; reportId:string};
