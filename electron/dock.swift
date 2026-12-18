import AppKit
import ApplicationServices
import Foundation

// Constrain only standard, visible windows of the active app on Orderly's display.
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
guard AXIsProcessTrustedWithOptions(options) else { exit(3) }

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
func setFrame(_ e:AXUIElement,_ r:CGRect){
    var p=r.origin,s=r.size
    if let v=AXValueCreate(.cgSize,&s){_ = AXUIElementSetAttributeValue(e,kAXSizeAttribute as CFString,v)}
    if let v=AXValueCreate(.cgPoint,&p){_ = AXUIElementSetAttributeValue(e,kAXPositionAttribute as CFString,v)}
}
func closeEnough(_ a:CGRect,_ b:CGRect)->Bool{
    abs(a.minX-b.minX)<3 && abs(a.minY-b.minY)<3 && abs(a.width-b.width)<3 && abs(a.height-b.height)<3
}
struct Changed { let element:AXUIElement; let original:CGRect; var applied:CGRect }
var changes:[Changed]=[]
func constrain(){
    guard let app=NSWorkspace.shared.frontmostApplication,app.processIdentifier != ownPID,
          app.bundleIdentifier != "com.apple.finder" || app.activationPolicy == .regular,
          app.activationPolicy == .regular else{return}
    let application=AXUIElementCreateApplication(app.processIdentifier)
    AXUIElementSetMessagingTimeout(application,0.25)
    guard let windows=attr(application,kAXWindowsAttribute as String) as? [AXUIElement] else{return}
    for e in windows.prefix(30){
        guard (attr(e,kAXSubroleAttribute as String) as? String) == "AXStandardWindow",
              !flag(e,kAXMinimizedAttribute as String),!flag(e,"AXFullScreen"),
              let r=frame(e),r.width>0,r.height>0,
              screen.contains(CGPoint(x:r.midX,y:r.midY)),r.maxX>usable.maxX+2,
              r.intersects(screen) else{continue}
        var target=r
        target.size.width=min(r.width,usable.width)
        target.origin.x=max(usable.minX,min(r.minX,usable.maxX-target.width))
        if closeEnough(target,r){continue}
        let index=changes.firstIndex{CFEqual($0.element,e)}
        setFrame(e,target)
        if let applied=frame(e),!closeEnough(applied,r){
            if let i=index{changes[i].applied=applied}
            else{changes.append(Changed(element:e,original:r,applied:applied))}
        }
    }
}
var stopping=false
signal(SIGTERM,SIG_IGN);signal(SIGINT,SIG_IGN)
let term=DispatchSource.makeSignalSource(signal:SIGTERM,queue:.main)
term.setEventHandler{stopping=true};term.resume()
let interrupt=DispatchSource.makeSignalSource(signal:SIGINT,queue:.main)
interrupt.setEventHandler{stopping=true};interrupt.resume()
while !stopping && kill(parentPID,0)==0 {
    autoreleasepool{constrain()}
    RunLoop.current.run(until:Date(timeIntervalSinceNow:0.5))
}
// Restore only windows that still match the last frame we applied.
for c in changes.reversed(){if let current=frame(c.element),closeEnough(current,c.applied){setFrame(c.element,c.original)}}
