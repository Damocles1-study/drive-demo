// Render the temporary address locally. No external QR service.
#import <Foundation/Foundation.h>
#import <CoreImage/CoreImage.h>
int main(int argc, char **argv) {
  @autoreleasepool {
    if (argc != 3) return 1;
    CIFilter *filter = [CIFilter filterWithName:@"CIQRCodeGenerator"];
    [filter setValue:[@(argv[1]) dataUsingEncoding:NSUTF8StringEncoding] forKey:@"inputMessage"];
    CIImage *code = filter.outputImage;
    CIImage *bg = [[CIImage imageWithColor:CIColor.whiteColor]
                    imageByCroppingToRect:CGRectInset(code.extent, -4, -4)];
    CIImage *image = [[code imageByCompositingOverImage:bg]
                       imageByApplyingTransform:CGAffineTransformMakeScale(9, 9)];
    CGColorSpaceRef space = CGColorSpaceCreateDeviceRGB();
    BOOL ok = [[CIContext context] writePNGRepresentationOfImage:image
        toURL:[NSURL fileURLWithPath:@(argv[2])] format:kCIFormatRGBA8
        colorSpace:space options:@{} error:nil];
    CGColorSpaceRelease(space);
    return ok ? 0 : 1;
  }
}
