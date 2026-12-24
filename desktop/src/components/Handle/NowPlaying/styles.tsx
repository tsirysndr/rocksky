export const styles = {
  Progressbar: {
    BarContainer: {
      style: {
        marginLeft: 0,
        marginRight: 0,
      },
    },
    BarProgress: {
      style: () => ({
        backgroundColor: "var(--color-primary)",
      }),
    },
    Bar: {
      style: () => ({
        backgroundColor: "color-mix(in srgb, var(--color-text) 22%, transparent)",
      }),
    },
  },
};

export default styles;
