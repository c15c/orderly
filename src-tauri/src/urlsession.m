#import <Foundation/Foundation.h>
#import <dispatch/dispatch.h>
#include <stdlib.h>
#include <string.h>

// Only Rust's validated bridge command calls this function. Never follow redirects
// or log URLs, headers, bodies, keys, or arbitrary NSError userInfo.
@interface OrderlyBridgeDelegate : NSObject <NSURLSessionTaskDelegate>
@end
@implementation OrderlyBridgeDelegate
- (void)URLSession:(NSURLSession *)session task:(NSURLSessionTask *)task
 willPerformHTTPRedirection:(NSHTTPURLResponse *)response
 newRequest:(NSURLRequest *)request
 completionHandler:(void (^)(NSURLRequest *))completionHandler {
    completionHandler(nil);
}
@end

static NSString *safeDomain(NSError *error) {
    if ([error.domain isEqualToString:NSURLErrorDomain]) return @"NSURLErrorDomain";
    if ([error.domain isEqualToString:NSPOSIXErrorDomain]) return @"NSPOSIXErrorDomain";
    if ([error.domain isEqualToString:NSOSStatusErrorDomain]) return @"NSOSStatusErrorDomain";
    if ([error.domain isEqualToString:NSMachErrorDomain]) return @"NSMachErrorDomain";
    if ([error.domain isEqualToString:@"kCFErrorDomainCFNetwork"]) return @"CFNetwork";
    return @"other";
}

static NSString *safeError(NSError *error) {
    NSString *hint = @"transport failure";
    if ([error.domain isEqualToString:NSURLErrorDomain]) {
        switch (error.code) {
            case NSURLErrorTimedOut: hint = @"timeout"; break;
            case NSURLErrorCannotFindHost:
            case NSURLErrorDNSLookupFailed: hint = @"DNS lookup failed"; break;
            case NSURLErrorCannotConnectToHost: hint = @"cannot connect to host"; break;
            case NSURLErrorNetworkConnectionLost: hint = @"connection lost"; break;
            case NSURLErrorNotConnectedToInternet: hint = @"network unavailable"; break;
            case NSURLErrorSecureConnectionFailed: hint = @"TLS handshake failed"; break;
            case NSURLErrorServerCertificateUntrusted:
            case NSURLErrorServerCertificateHasBadDate:
            case NSURLErrorServerCertificateHasUnknownRoot:
            case NSURLErrorServerCertificateNotYetValid: hint = @"certificate validation failed"; break;
            case NSURLErrorAppTransportSecurityRequiresSecureConnection: hint = @"App Transport Security rejected connection"; break;
            case NSURLErrorCancelled: hint = @"request cancelled"; break;
        }
    }
    NSMutableString *message = [NSMutableString stringWithFormat:@"Mac URLSession: %@ (%@ %ld)", hint, safeDomain(error), (long)error.code];
    NSError *cause = error.userInfo[NSUnderlyingErrorKey];
    for (int i = 0; i < 3 && [cause isKindOfClass:[NSError class]]; i++) {
        [message appendFormat:@"; underlying %@ %ld", safeDomain(cause), (long)cause.code];
        cause = cause.userInfo[NSUnderlyingErrorKey];
    }
    return message;
}

// Result is malloc-owned; Rust releases it through orderly_free. HTTP status 0
// means a local/transport error. No pointer owned by Rust is retained asynchronously.
char *orderly_urlsession_request(const char *url, const char *method,
                                 const char *token, const char *body, int *status) {
    @autoreleasepool {
        *status = 0;
        NSURL *destination = [NSURL URLWithString:[NSString stringWithUTF8String:url]];
        NSString *verb = [NSString stringWithUTF8String:method];
        NSString *key = [NSString stringWithUTF8String:token];
        if (!destination || !verb || !key) return strdup("Invalid native request");
        NSURLSessionConfiguration *config = [NSURLSessionConfiguration ephemeralSessionConfiguration];
        config.timeoutIntervalForRequest = 30;
        config.timeoutIntervalForResource = 90;
        config.requestCachePolicy = NSURLRequestReloadIgnoringLocalCacheData;
        config.URLCache = nil;
        config.HTTPCookieStorage = nil;
        config.HTTPShouldSetCookies = NO;
        config.URLCredentialStorage = nil;
        // Use the operating system's normal trust, DNS, proxy and network policy.
        OrderlyBridgeDelegate *delegate = [[OrderlyBridgeDelegate alloc] init];
        NSURLSession *session = [NSURLSession sessionWithConfiguration:config delegate:delegate delegateQueue:nil];
        NSMutableURLRequest *request = [NSMutableURLRequest requestWithURL:destination];
        request.HTTPMethod = verb;
        [request setValue:@"https://c15c.github.io" forHTTPHeaderField:@"Origin"];
        [request setValue:@"application/json" forHTTPHeaderField:@"Accept"];
        [request setValue:@"no-store" forHTTPHeaderField:@"Cache-Control"];
        [request setValue:[@"Bearer " stringByAppendingString:key] forHTTPHeaderField:@"Authorization"];
        if (body) {
            request.HTTPBody = [NSData dataWithBytes:body length:strlen(body)];
            [request setValue:@"application/json" forHTTPHeaderField:@"Content-Type"];
        }
        dispatch_semaphore_t done = dispatch_semaphore_create(0);
        __block NSData *payload = nil;
        __block NSURLResponse *reply = nil;
        __block NSError *failure = nil;
        NSURLSessionDataTask *task = [session dataTaskWithRequest:request completionHandler:^(NSData *data, NSURLResponse *response, NSError *error) {
            payload = data;
            reply = response;
            failure = error;
            dispatch_semaphore_signal(done);
        }];
        [task resume];
        if (dispatch_semaphore_wait(done, dispatch_time(DISPATCH_TIME_NOW, 100LL * NSEC_PER_SEC)) != 0) {
            [session invalidateAndCancel];
            return strdup("Mac URLSession: request exceeded 100 second limit");
        }
        [session finishTasksAndInvalidate];
        if (failure) return strdup(safeError(failure).UTF8String);
        if (![reply isKindOfClass:[NSHTTPURLResponse class]]) return strdup("Mac URLSession: no HTTP response");
        NSInteger code = ((NSHTTPURLResponse *)reply).statusCode;
        if (code >= 300 && code < 400) return strdup("Unexpected bridge redirect; request stopped");
        if (code < 200 || code > 599) return strdup("Mac URLSession: invalid HTTP response status");
        if (payload.length > 16 * 1024 * 1024) return strdup("Bridge response exceeds 16 MB");
        if (payload.length && memchr(payload.bytes, 0, payload.length)) return strdup("Bridge returned invalid JSON text");
        NSString *text = payload.length ? [[NSString alloc] initWithData:payload encoding:NSUTF8StringEncoding] : @"";
        if (!text) return strdup("Bridge returned non-UTF-8 text");
        *status = (int)code;
        return strdup(text.UTF8String);
    }
}

void orderly_free(char *value) { free(value); }
