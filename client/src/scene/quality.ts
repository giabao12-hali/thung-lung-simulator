/** Độ nét đang dùng so với độ nét đầy đủ; nấc đầu là nét nhất */
export const STEPS = [1, 0.85, 0.72, 0.6];
const WINDOW = 1;
/** Dưới mức này trong hai giây liền thì giảm một nấc */
const SLOW = 50;
/** Trên mức này đủ lâu thì thử tăng lại một nấc */
const SMOOTH = 57;
const PATIENCE = 12;
const LONGEST = 200;

/**
 * Giữ khung hình đều trên máy yếu: chậm thì vẽ ít điểm ảnh hơn, rảnh thì nét trở lại.
 * Tăng nét mà lại chậm ngay thì lần sau chờ lâu hơn, để hình không cứ nét rồi mờ.
 */
export class Quality {
  step = 0;
  private time = 0;
  private frames = 0;
  private slow = 0;
  private calm = 0;
  private wait = PATIENCE;
  private raised = Infinity;

  /** Gọi mỗi khung hình; trả về true khi vừa đổi nấc. */
  tick(dt: number): boolean {
    // Vừa quay lại từ thẻ khác hoặc đang dựng bản đồ: không tính.
    if (dt > 0.25) {
      this.time = this.frames = this.slow = 0;
      return false;
    }
    this.time += dt;
    this.frames++;
    if (this.time < WINDOW) return false;
    const fps = this.frames / this.time;
    this.raised += this.time;
    this.time = this.frames = 0;
    this.slow = fps < SLOW ? this.slow + 1 : 0;
    this.calm = fps > SMOOTH ? this.calm + 1 : 0;
    if (this.slow >= 2 && this.step < STEPS.length - 1) {
      if (this.raised < 10) this.wait = Math.min(LONGEST, this.wait * 2);
      this.step++;
      this.slow = this.calm = 0;
      return true;
    }
    if (this.calm >= this.wait && this.step > 0) {
      this.step--;
      this.raised = this.slow = this.calm = 0;
      return true;
    }
    return false;
  }
}
