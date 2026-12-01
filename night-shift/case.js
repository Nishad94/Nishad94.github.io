// Every observation belongs to one source and one clock (UTC).
export const stations = [
  {id:"pay", name:"Payments Hall", x:-15,z:0, w:10,d:8,h:6,color:"#cda17c", role:"Payments engineer", person:"Mira", device:"Outbox terminal",
   question:"Could settlement succeed without creating its event?", reply:"We insert an outbox row in the settlement transaction. The relay publishes separately. Check both rows for P-047 before you clear my team.",
   follow:"What does the relay acknowledgement prove?",answer:"The broker acknowledged this send. I can’t see whether Finance applied it.",
   title:"Settlement & relay audit",raw:"02:13:01  TX 77  P-047 settled + outbox E47 committed\n02:13:02  relay E47  broker ack  p=7 off=881",fact:"Payments committed the settlement and its outbox row together. The relay later received a broker acknowledgement."},
  {id:"log",name:"Broker Exchange",x:1,z:-13,w:11,d:8,h:8,color:"#6aa6c0",role:"Kafka engineer",person:"Dev",device:"Partition console",
   question:"What exactly is our green dashboard measuring?",reply:"It compares the group's committed next offset with the partition end. I can read those numbers and look up E47 in the retained log.",
   follow:"Could the record have landed on another partition?",answer:"Look at the relay acknowledgement. Use its partition and offset to fetch the record directly.",
   title:"Partition 7 snapshot",raw:"02:14:00  p7[881] = E47 / P-047 / settled\nlog end (next): 882\nfinance-v3 committed (next): 882\nconsumer lag: 0",fact:"E47 exists at offset 881. The Finance group committed 882, the next offset. Lag measures its position."},
  {id:"db",name:"Finance House",x:16,z:0,w:11,d:8,h:6.5,color:"#91b29c",role:"Finance product manager",person:"Ira",device:"Reconciliation desk",
   question:"When does a merchant count as paid?",reply:"When a posting exists in the ledger for its settlement event. A status badge in Payments won’t release a payout. Search E47 in our ledger and pending queue.",
   follow:"Is the exposure permanent loss?",answer:"About $2M in settlements per minute is awaiting reconciliation across the incident. That’s delayed money. One traced payment is our sample.",
   title:"Downstream reconciliation",raw:"02:14:01  settlement P-047 / E47\nledger postings: 0    pending: 0\n02:13:04  DB transaction E47: ROLLBACK",fact:"The Finance transaction rolled back. Neither a posting nor a durable pending item exists for E47."}
];
export const trace={id:"trace",name:"Relay kiosk",x:-3,z:10,title:"Consumer process trace",raw:"finance-v3 / worker 19 / p7\n02:13:02.104  fetched 881 (E47)\n02:13:02.110  commitSync(882) OK\n02:13:04.018  posting transaction aborted\n02:13:05.200  replacement resumed at 882",fact:"The old consumer committed its offset before its database write finished. Its replacement resumed beyond E47."};
export const bridge={id:"bridge",name:"Command bridge",x:8,z:14};
export const findings=[...stations,trace];
export const decisions=[
 {label:"What broke?",choices:["The outbox relay never published E47.","Finance advanced its offset before its ledger write was durable.","The broker reordered two records on partition 7."],right:1,feedback:"Follow E47 from its broker acknowledgement to worker 19. Which irreversible step happened first?"},
 {label:"Which two exhibits establish the failure window?",choices:["Settlement audit + zero-lag graph","Outbox acknowledgement + pending queue","Consumer process trace + downstream reconciliation"],right:2,feedback:"One exhibit should establish the order of operations. The other should establish the durable outcome."},
 {label:"How do you recover safely?",choices:["Pause the affected consumer, fix commit ordering, then replay the affected range with event-ID deduplication.","Reset every group to the beginning immediately.","Publish fresh settlement IDs for all merchants."],right:0,feedback:"A replay can also reach successful payments. Preserve event identity and prevent duplicate financial effects."},
 {label:"What proves recovery?",choices:["The consumer group shows zero lag.","The replacement worker has stayed up for a minute.","Reconcile affected settlement IDs to exactly one correct ledger posting each and monitor aged gaps."],right:2,feedback:"The recovery check must observe the merchant-facing outcome, including duplicates."}
];
