import AppKit
import ApplicationServices
import Foundation

// Constrain ordinary visible windows on Orderly's display, including windows behind it.
// No keyboard monitoring, no content reads, no network.
let args = CommandLine.arguments
guard args.count == 9,
      let x = Double(args[1]), let y = Double(args[2]),
      let w = Double(args[3]), let h = Double(args[4]),
      let reserved = Double(args[5]), let ownPID = Int32(args[6]),
      let parentPID = Int32(args[7]) else { exit(2) }
let screen = CGRect(x:x,y:y,width:w,height:h)
let usable = CGRect(x:x,y:y,width:max(0,w-reserved),height:h)
guard usable.width >= 240 else { exit(2) }
let prompt = args[8] == "prompt"
let options = [kAXTrustedCheckOptionPrompt.takeUnretainedValue() as String: prompt] as CFDictionary
func report(_ values:[String:Any]){
    if let bytes=try? JSONSerialization.data(withJSONObject:values),let line=String(data:bytes,encoding:.utf8){print(line);fflush(stdout)}
}
var trusted=AXIsProcessTrustedWithOptions(options)
report(["trusted":trusted])


func attr(_ e:AXUIElement,_ key:String)->CFTypeRef? {
    var v:CFTypeRef?
    return AXUIElementCopyAttributeValue(e,key as CFString,&v) == .success ? v : nil
}
func flag(_ e:AXUIElement,_ key:String)->Bool { (attr(e,key) as? Bool) ?? false }
func frame(_ e:AXUIElement)->CGRect? {
    guard let p=attr(e,kAXPositionAttribute as String),let s=attr(e,kAXSizeAttribute as String),
          CFGetTypeID(p)==AXValueGetTypeID(),CFGetTypeID(s)==AXValueGetTypeID() else{return nil}
    var point=CGPoint.zero,size=CGSize.zero
    guard AXValueGetValue(p as! AXValue,.cgPoint,&point),AXValueGetValue(s as! AXValue,.cgSize,&size) else{return nil}
    return CGRect(origin:point,size:size)
}
@discardableResult func setFrame(_ e:AXUIElement,_ r:CGRect)->Int{
    var p=r.origin,s=r.size
    var error=0
    if let v=AXValueCreate(.cgSize,&s){let result=AXUIElementSetAttributeValue(e,kAXSizeAttribute as CFString,v);if result != .success {error=Int(result.rawValue)}}
    if let v=AXValueCreate(.cgPoint,&p){let result=AXUIElementSetAttributeValue(e,kAXPositionAttribute as CFString,v);if result != .success {error=Int(result.rawValue)}}
    return error
}
func closeEnough(_ a:CGRect,_ b:CGRect)->Bool{
    abs(a.minX-b.minX)<3 && abs(a.minY-b.minY)<3 && abs(a.width-b.width)<3 && abs(a.height-b.height)<3
}
struct Changed { let element:AXUIElement; let original:CGRect; var applied:CGRect }
var changes:[Changed]=[]
func constrain(){
    var examined=0,overlapping=0,adjusted=0,failed=0,lastError=0
    let apps=NSWorkspace.shared.runningApplications.filter{ $0.processIdentifier != ownPID && $0.activationPolicy == .regular && !$0.isHidden && !$0.isTerminated }
    for app in apps {
    let application=AXUIElementCreateApplication(app.processIdentifier)
    AXUIElementSetMessagingTimeout(application,0.15)
    guard let windows=attr(application,kAXWindowsAttribute as String) as? [AXUIElement] else{continue}
    for e in windows.prefix(30){
        examined += 1
        guard (attr(e,kAXSubroleAttribute as String) as? String) == "AXStandardWindow",
              !flag(e,kAXMinimizedAttribute as String),!flag(e,"AXFullScreen"),
              let r=frame(e),r.width>0,r.height>0,
              r.maxX>usable.maxX+2,r.intersects(screen),
              r.intersection(screen).width >= r.width*0.5,
              r.intersection(screen).height >= r.height*0.5 else{continue}
        overlapping += 1
        var target=r
        target.size.width=min(r.width,usable.width)
        target.origin.x=max(usable.minX,min(r.minX,usable.maxX-target.width))
        if closeEnough(target,r){continue}
        let index=changes.firstIndex{CFEqual($0.element,e)}
        let err=setFrame(e,target);if err != 0 {lastError=err}
        if let applied=frame(e),!closeEnough(applied,r){
            adjusted += 1
            if let i=index{changes[i].applied=applied}
            else{changes.append(Changed(element:e,original:r,applied:applied))}
            if applied.maxX>usable.maxX+3 {failed += 1}
        }else{failed += 1}
    }
    }
    report(["trusted":true,"examined":examined,"overlapping":overlapping,"adjusted":adjusted,"failed":failed,"error":lastError])
}
var stopping=false
signal(SIGTERM,SIG_IGN);signal(SIGINT,SIG_IGN)
let term=DispatchSource.makeSignalSource(signal:SIGTERM,queue:.main)
term.setEventHandler{stopping=true};term.resume()
let interrupt=DispatchSource.makeSignalSource(signal:SIGINT,queue:.main)
interrupt.setEventHandler{stopping=true};interrupt.resume()
while !stopping && kill(parentPID,0)==0 {
    trusted=AXIsProcessTrusted()
    if trusted {autoreleasepool{constrain()}} else {report(["trusted":false])}
    RunLoop.current.run(until:Date(timeIntervalSinceNow:1.0))
}
// Restore only windows that still match the last frame we applied.
for c in changes.reversed(){if let current=frame(c.element),closeEnough(current,c.applied){setFrame(c.element,c.original)}}
