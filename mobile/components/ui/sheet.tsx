import { Modal, Pressable, Text, View } from "react-native"
import Animated, { ReduceMotion, SlideInDown } from "react-native-reanimated"
import { SafeAreaView } from "react-native-safe-area-context"

const ENTERING = SlideInDown.springify()
    .damping(20)
    .reduceMotion(ReduceMotion.System)

/**
 * A panel from the bottom of the screen, over a dimmed backdrop. Tapping the
 * backdrop or the Android back button closes it.
 */
export function Sheet({
    testID,
    closeLabel,
    onClose,
    children,
}: {
    testID: string
    closeLabel: string
    onClose: () => void
    children: React.ReactNode
}) {
    return (
        <Modal
            transparent
            visible
            animationType="fade"
            statusBarTranslucent
            navigationBarTranslucent
            onRequestClose={onClose}
        >
            <View className="flex-1 justify-end">
                <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={closeLabel}
                    onPress={onClose}
                    className="absolute inset-0 bg-foreground opacity-40 dark:bg-background dark:opacity-70"
                />
                {/* NativeWind does not style Animated.View */}
                <Animated.View entering={ENTERING}>
                    <SafeAreaView
                        edges={["bottom"]}
                        testID={testID}
                        accessibilityViewIsModal
                        className="max-h-[80vh] rounded-t-3xl border-t border-border bg-card px-2 pt-3"
                    >
                        {children}
                    </SafeAreaView>
                </Animated.View>
            </View>
        </Modal>
    )
}

/** One choice in a sheet, at least 44pt high */
export function SheetOption({
    label,
    icon,
    isDestructive = false,
    disabled = false,
    onPress,
    ref,
}: {
    label: string
    icon?: React.ReactNode
    isDestructive?: boolean
    disabled?: boolean
    onPress: () => void
    ref?: React.Ref<View>
}) {
    return (
        <Pressable
            ref={ref}
            accessibilityRole="button"
            accessibilityLabel={label}
            accessibilityState={{ disabled }}
            disabled={disabled}
            onPress={onPress}
            className={`min-h-11 flex-row items-center gap-4 rounded-xl px-4 py-3 active:bg-secondary ${
                disabled ? "opacity-50" : ""
            }`}
        >
            {icon}
            <Text
                className={`text-base ${
                    isDestructive ? "text-destructive" : "text-foreground"
                }`}
            >
                {label}
            </Text>
        </Pressable>
    )
}
