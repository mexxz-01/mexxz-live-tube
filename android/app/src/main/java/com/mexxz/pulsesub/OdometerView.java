package com.mexxz.pulsesub;

import android.animation.ValueAnimator;
import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.Typeface;
import android.util.AttributeSet;
import android.view.View;
import android.view.animation.DecelerateInterpolator;

/**
 * Smooth vertical rolling digit odometer for real-time subscriber counts.
 */
public class OdometerView extends View {
    private final Paint digitPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Paint sepPaint = new Paint(Paint.ANTI_ALIAS_FLAG);

    private String targetText = "0";
    private float[] animOffsets = new float[0];
    private float[] fromDigits = new float[0];
    private float[] toDigits = new float[0];
    private float progress = 1f;
    private int flashColor = Color.WHITE;
    private ValueAnimator animator;

    public OdometerView(Context context) {
        super(context);
        init();
    }

    public OdometerView(Context context, AttributeSet attrs) {
        super(context, attrs);
        init();
    }

    private void init() {
        digitPaint.setColor(Color.parseColor("#F8FAFC"));
        digitPaint.setTypeface(Typeface.create(Typeface.MONOSPACE, Typeface.BOLD));
        digitPaint.setTextAlign(Paint.Align.CENTER);

        sepPaint.setColor(Color.parseColor("#94A3B8"));
        sepPaint.setTypeface(Typeface.create(Typeface.MONOSPACE, Typeface.BOLD));
        sepPaint.setTextAlign(Paint.Align.CENTER);
    }

    public void setValue(long value, int direction) {
        String next = Metrics.formatNumber(Math.max(0L, value));
        if (next.equals(targetText) && progress >= 1f) return;

        String prev = targetText;
        targetText = next;

        int len = next.length();
        float[] prevArr = new float[len];
        float[] nextArr = new float[len];

        for (int i = 0; i < len; i++) {
            char nc = next.charAt(i);
            if (nc >= '0' && nc <= '9') {
                nextArr[i] = nc - '0';
                int prevIdx = prev.length() - (len - i);
                if (prevIdx >= 0 && prevIdx < prev.length()) {
                    char pc = prev.charAt(prevIdx);
                    prevArr[i] = (pc >= '0' && pc <= '9') ? (pc - '0') : nextArr[i];
                } else {
                    prevArr[i] = Math.max(0f, nextArr[i] - 1f);
                }
            } else {
                nextArr[i] = -1f;
                prevArr[i] = -1f;
            }
        }

        fromDigits = prevArr;
        toDigits = nextArr;
        animOffsets = new float[len];

        if (direction > 0) flashColor = Color.parseColor("#86EFAC");
        else if (direction < 0) flashColor = Color.parseColor("#FCA5A5");
        else flashColor = Color.parseColor("#F8FAFC");

        if (animator != null) animator.cancel();
        animator = ValueAnimator.ofFloat(0f, 1f);
        animator.setDuration(550);
        animator.setInterpolator(new DecelerateInterpolator(2.2f));
        animator.addUpdateListener(va -> {
            progress = (float) va.getAnimatedValue();
            for (int i = 0; i < animOffsets.length; i++) {
                if (toDigits[i] >= 0f) {
                    animOffsets[i] = fromDigits[i] + (toDigits[i] - fromDigits[i]) * progress;
                }
            }
            invalidate();
        });
        animator.start();
    }

    @Override
    protected void onDraw(Canvas canvas) {
        super.onDraw(canvas);
        int w = getWidth();
        int h = getHeight();
        if (w <= 0 || h <= 0 || targetText.isEmpty()) return;

        int len = targetText.length();
        float maxTextSize = Math.min(h * 0.64f, (w * 0.9f) / Math.max(4, len * 0.68f));
        digitPaint.setTextSize(maxTextSize);
        sepPaint.setTextSize(maxTextSize * 0.9f);

        // Blend flash color back to primary white
        int baseColor = Color.parseColor("#F8FAFC");
        int r = (int) (Color.red(flashColor) + (Color.red(baseColor) - Color.red(flashColor)) * progress);
        int g = (int) (Color.green(flashColor) + (Color.green(baseColor) - Color.green(flashColor)) * progress);
        int b = (int) (Color.blue(flashColor) + (Color.blue(baseColor) - Color.blue(flashColor)) * progress);
        digitPaint.setColor(Color.rgb(r, g, b));

        float digitWidth = digitPaint.measureText("0");
        float sepWidth = sepPaint.measureText(",");
        float totalW = 0f;
        for (int i = 0; i < len; i++) {
            char c = targetText.charAt(i);
            totalW += (c >= '0' && c <= '9') ? digitWidth * 1.06f : sepWidth * 0.85f;
        }

        float startX = (w - totalW) / 2f;
        float centerY = h / 2f;
        Paint.FontMetrics fm = digitPaint.getFontMetrics();
        float baselineOffset = -(fm.ascent + fm.descent) / 2f;
        float rowHeight = maxTextSize * 1.15f;

        canvas.save();
        canvas.clipRect(0, centerY - rowHeight * 0.55f, w, centerY + rowHeight * 0.55f);

        float x = startX;
        for (int i = 0; i < len; i++) {
            char c = targetText.charAt(i);
            if (c >= '0' && c <= '9') {
                float cellW = digitWidth * 1.06f;
                float cx = x + cellW / 2f;
                float currentVal = (i < animOffsets.length && progress < 1f) ? animOffsets[i] : (c - '0');
                int baseDigit = (int) Math.floor(currentVal);
                float frac = currentVal - baseDigit;

                for (int d = baseDigit - 1; d <= baseDigit + 1; d++) {
                    int displayDigit = ((d % 10) + 10) % 10;
                    float y = centerY + baselineOffset + (d - baseDigit - frac) * rowHeight;
                    canvas.drawText(String.valueOf(displayDigit), cx, y, digitPaint);
                }
                x += cellW;
            } else {
                float cellW = sepWidth * 0.85f;
                canvas.drawText(String.valueOf(c), x + cellW / 2f, centerY + baselineOffset, sepPaint);
                x += cellW;
            }
        }
        canvas.restore();
    }
}
